// =============================================
// GIRL FIT - Renovación de membresías
// =============================================
// Pago + membresía en UNA sola transacción. Precio y duración salen del catálogo.
// Si la clienta aún tiene días vigentes, la nueva membresía empieza cuando termina la actual.
const { sequelize, Cliente, ClienteMembresia, Pago, Membresia } = require('../models');
const { Op } = require('sequelize');
const { AppError } = require('../utils/errores');
const { METODOS_PAGO, fechaLocal, sumarDias, precioVigente } = require('../utils/constantes');

class RenovacionService {
  // Calcula fechas sin guardar nada (para mostrar "Inicia / Vence" antes de confirmar)
  async calcular(clienteId, planId, transaction = null) {
    const cliente = await Cliente.findByPk(clienteId, { transaction });
    if (!cliente || cliente.estado !== 'Activo') throw new AppError('La clienta no existe o no está activa.', 404);

    const plan = await Membresia.findOne({ where: { id: planId, estado: 'Activo' }, transaction });
    if (!plan) throw new AppError('La membresía seleccionada no existe o está inactiva.', 400);

    const hoy = fechaLocal();
    // La membresía vigente que vence más tarde (si renueva antes de tiempo, no pierde días)
    const actual = await ClienteMembresia.findOne({
      where: { cliente_id: clienteId, estado: 'Activa', fecha_vencimiento: { [Op.gte]: hoy } },
      order: [['fecha_vencimiento', 'DESC']],
      transaction,
      ...(transaction ? { lock: transaction.LOCK.UPDATE } : {})
    });

    const inicio = actual ? sumarDias(actual.fecha_vencimiento, 1) : hoy;
    // Misma regla que la inscripción: vencimiento = inicio + duración del plan
    const vencimiento = sumarDias(inicio, plan.duracion_dias);

    return {
      cliente, plan, inicio, vencimiento, precio: precioVigente(plan),
      membresiaActual: actual ? { tipo: actual.tipo, vence: actual.fecha_vencimiento } : null
    };
  }

  // canal 'En línea' = ya cobrado por la pasarela (pagoOnlineService)
  async renovar({ cliente_id, plan_id, metodo_pago, partes, operacion }, usuarioId, { canal = 'Presencial' } = {}) {
    if (!METODOS_PAGO.includes(metodo_pago) && metodo_pago !== 'Mixto') throw new AppError('Selecciona un método de pago válido.');
    const pagoPartes = require('../utils/pagoPartes');

    return await sequelize.transaction(async (t) => {
      const calculo = await this.calcular(cliente_id, plan_id, t);
      const { cliente, plan, inicio, membresiaActual, precio } = calculo;
      let { vencimiento } = calculo;
      // Pago en partes (solo en recepción): las partes deben sumar justo el precio
      const cobro = await pagoPartes.metodoYPartes(metodo_pago, partes, precio, { canal, operacion });

      // Días a favor por "Trae a tu amiga" (los ganó sin membresía vigente): se suman a esta y vuelven a 0
      const regalo = await require('./referidosService').usarDiasAFavor(cliente.id, t);
      if (regalo) vencimiento = require('../utils/constantes').sumarDias(vencimiento, regalo);
      const membresia = await ClienteMembresia.create({
        cliente_id: cliente.id,
        catalogo_id: plan.id,
        tipo: plan.nombre,
        precio,
        fecha_inicio: inicio,
        fecha_vencimiento: vencimiento,
        estado: 'Activa',
        observaciones: (membresiaActual ? `Renovación (continúa tras la vigente hasta ${membresiaActual.vence})` : 'Renovación') + (regalo ? ` | +${regalo} días a favor por "Trae a tu amiga"` : '')
      }, { transaction: t });

      const pago = await Pago.create({
        cliente_id: cliente.id,
        membresia_id: membresia.id,
        concepto: 'Renovación - ' + plan.nombre,
        monto: precio,
        metodo_pago,
        canal,
        estado: 'Pagado',
        operacion: cobro.operacion,
        registrado_por: usuarioId
      }, { transaction: t });
      await pago.update({ comprobante: require('./configWebService').numeroNotaVenta(pago.id) }, { transaction: t });
      await pagoPartes.guardarPartes((sql, params) => sequelize.query(sql, { replacements: params, transaction: t }), pago.id, cobro.partes);

      return { cliente, plan, membresia, pago, inicio, vencimiento, usuarioId, precio };
    });
  }

  // ---------- Cambio de membresía ----------
  // La membresía vigente pasa a otra del catálogo (ej. 2 meses → 6 meses). No se crea otra fila: la misma toma el
  // tipo nuevo y vence contando desde hoy. La nueva se cobra aparte. Lo de antes queda en cambios_membresia.
  async calcularCambio(membresiaId, planId, transaction = null) {
    const lock = transaction ? { transaction, lock: transaction.LOCK.UPDATE } : {};
    const m = await ClienteMembresia.findByPk(membresiaId, lock);
    if (!m) throw new AppError('Membresía no encontrada.', 404);
    const hoy = fechaLocal();
    const inicio = String(m.fecha_inicio).slice(0, 10);
    const vence = String(m.fecha_vencimiento).slice(0, 10);
    if (m.estado !== 'Activa' || vence < hoy) throw new AppError('Solo se puede cambiar una membresía vigente. Si ya venció, usa Renovar.');
    if (inicio > hoy) throw new AppError('Esta membresía todavía no empieza: anúlala y vende la que quiere.');

    const [[congelada]] = await sequelize.query(
      "SELECT id FROM congelamientos WHERE membresia_id = ? AND estado = 'Activo' AND hasta >= CURDATE() LIMIT 1",
      { replacements: [m.id], transaction });
    if (congelada) throw new AppError('Esta membresía está congelada (o tiene un congelamiento programado). Termina el congelamiento antes de cambiarla.');
    const despues = await ClienteMembresia.findOne({
      where: { cliente_id: m.cliente_id, estado: 'Activa', id: { [Op.ne]: m.id }, fecha_inicio: { [Op.gt]: inicio } }, transaction });
    if (despues) throw new AppError(`Tiene otra membresía que empieza el ${String(despues.fecha_inicio).slice(0, 10).split('-').reverse().join('/')}. Cambia esa o anúlala primero.`);

    const { cliente, plan, precio } = await this.calcular(m.cliente_id, planId, transaction);
    if (plan.id === m.catalogo_id || plan.nombre === m.tipo) throw new AppError('Elige una membresía distinta a la que ya tiene.');

    const diasRestantes = Math.round((new Date(vence + 'T00:00:00') - new Date(hoy + 'T00:00:00')) / 86400000);
    return {
      membresia: m, cliente, plan, precio, inicio, hoy,
      vencimiento: sumarDias(hoy, plan.duracion_dias),
      anterior: { tipo: m.tipo, precio: Number(m.precio), vence, diasRestantes }
    };
  }

  async cambiar({ membresia_id, plan_id, metodo_pago, partes, operacion }, usuarioId) {
    if (!METODOS_PAGO.includes(metodo_pago) && metodo_pago !== 'Mixto') throw new AppError('Selecciona un método de pago válido.');
    const pagoPartes = require('../utils/pagoPartes');

    return await sequelize.transaction(async (t) => {
      const c = await this.calcularCambio(membresia_id, plan_id, t);
      const { membresia: m, plan, precio, vencimiento, anterior, cliente, hoy } = c;
      const cobro = await pagoPartes.metodoYPartes(metodo_pago, partes, precio, { canal: 'Presencial', operacion });

      const pago = await Pago.create({
        cliente_id: cliente.id, membresia_id: m.id,
        concepto: `Cambio de membresía - ${anterior.tipo} → ${plan.nombre}`.slice(0, 200),
        monto: precio, metodo_pago, canal: 'Presencial', estado: 'Pagado', operacion: cobro.operacion, registrado_por: usuarioId
      }, { transaction: t });
      await pago.update({ comprobante: require('./configWebService').numeroNotaVenta(pago.id) }, { transaction: t });
      await pagoPartes.guardarPartes((sql, params) => sequelize.query(sql, { replacements: params, transaction: t }), pago.id, cobro.partes);

      await sequelize.query(
        `INSERT INTO cambios_membresia (membresia_id, tipo_anterior, catalogo_anterior_id, precio_anterior, vence_anterior, dias_restantes,
           tipo_nuevo, catalogo_nuevo_id, precio_nuevo, vence_nuevo, pago_id, registrado_por)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        { replacements: [m.id, anterior.tipo, m.catalogo_id, anterior.precio, anterior.vence, Math.max(0, anterior.diasRestantes),
          plan.nombre, plan.id, precio, vencimiento, pago.id, usuarioId], transaction: t });

      const nota = `Cambio el ${hoy.split('-').reverse().join('/')}: ${anterior.tipo} → ${plan.nombre}`;
      await m.update({
        catalogo_id: plan.id, tipo: plan.nombre, precio, fecha_vencimiento: vencimiento,
        observaciones: `${m.observaciones ? m.observaciones + ' | ' : ''}${nota}`
      }, { transaction: t });

      return { cliente, plan, membresia: m, pago, anterior, vencimiento, precio };
    });
  }

  // Al anular el pago de un cambio: la membresía vuelve a como estaba (no se cancela). Devuelve null si el pago no
  // era de un cambio. Solo se puede deshacer el último cambio de esa membresía.
  async deshacerCambio(pago, t) {
    const [[cambio]] = await sequelize.query(
      "SELECT * FROM cambios_membresia WHERE pago_id = ? AND estado = 'Activo'", { replacements: [pago.id], transaction: t });
    if (!cambio) return null;
    const [[ultimo]] = await sequelize.query(
      "SELECT id FROM cambios_membresia WHERE membresia_id = ? AND estado = 'Activo' ORDER BY id DESC LIMIT 1", { replacements: [cambio.membresia_id], transaction: t });
    if (ultimo.id !== cambio.id) throw new AppError('Después de este cambio hubo otro: anula primero el pago del último cambio.');
    const m = await ClienteMembresia.findByPk(cambio.membresia_id, { transaction: t, lock: t.LOCK.UPDATE });
    await m.update({
      catalogo_id: cambio.catalogo_anterior_id, tipo: cambio.tipo_anterior, precio: cambio.precio_anterior,
      fecha_vencimiento: typeof cambio.vence_anterior === 'string' ? cambio.vence_anterior.slice(0, 10) : fechaLocal(cambio.vence_anterior),
      observaciones: `${m.observaciones ? m.observaciones + ' | ' : ''}Se deshizo el cambio a ${cambio.tipo_nuevo} (pago ${pago.comprobante || '#' + pago.id} anulado)`
    }, { transaction: t });
    await sequelize.query("UPDATE cambios_membresia SET estado = 'Anulado' WHERE id = ?", { replacements: [cambio.id], transaction: t });
    return { id: m.id, tipo: cambio.tipo_nuevo, vuelveA: cambio.tipo_anterior };
  }
}

module.exports = new RenovacionService();
