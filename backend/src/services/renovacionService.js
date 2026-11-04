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
  async renovar({ cliente_id, plan_id, metodo_pago, partes }, usuarioId, { canal = 'Presencial' } = {}) {
    if (!METODOS_PAGO.includes(metodo_pago) && metodo_pago !== 'Mixto') throw new AppError('Selecciona un método de pago válido.');
    const pagoPartes = require('../utils/pagoPartes');

    return await sequelize.transaction(async (t) => {
      const { cliente, plan, inicio, vencimiento, membresiaActual, precio } = await this.calcular(cliente_id, plan_id, t);
      // Pago en partes (solo en recepción): las partes deben sumar justo el precio
      const cobro = pagoPartes.metodoYPartes(metodo_pago, partes, precio, { canal });

      const membresia = await ClienteMembresia.create({
        cliente_id: cliente.id,
        catalogo_id: plan.id,
        tipo: plan.nombre,
        precio,
        fecha_inicio: inicio,
        fecha_vencimiento: vencimiento,
        estado: 'Activa',
        observaciones: membresiaActual ? `Renovación (continúa tras la vigente hasta ${membresiaActual.vence})` : 'Renovación'
      }, { transaction: t });

      const pago = await Pago.create({
        cliente_id: cliente.id,
        membresia_id: membresia.id,
        concepto: 'Renovación - ' + plan.nombre,
        monto: precio,
        metodo_pago,
        canal,
        estado: 'Pagado',
        registrado_por: usuarioId
      }, { transaction: t });
      await pago.update({ comprobante: 'NV-' + String(pago.id).padStart(6, '0') }, { transaction: t });
      await pagoPartes.guardarPartes((sql, params) => sequelize.query(sql, { replacements: params, transaction: t }), pago.id, cobro.partes);

      return { cliente, plan, membresia, pago, inicio, vencimiento, usuarioId, precio };
    });
  }
}

module.exports = new RenovacionService();
