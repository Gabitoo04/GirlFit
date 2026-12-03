const PagoRepository = require("../repositories/pagoRepository");
const { sequelize, Pago, ClienteMembresia } = require("../models");
const { QueryTypes } = require("sequelize");
const { leerPaginacion, respuesta } = require('../utils/paginacion');
const { AppError, soloCampos } = require("../utils/errores");
const { METODOS_PAGO } = require("../utils/constantes");

const ESTADOS_EDITABLES = ['Pagado', 'Pendiente']; // 'Cancelado' solo mediante anular()

const validar = require("../utils/validar");
// Hasta 2 decimales, sin "1e3" ni negativos (utils/validar.js)
const validarMonto = (monto) => require("../utils/validar").monto(monto, { campo: 'El monto', max: 100000 });

// Un cobro libre ("Registrar pago") no puede hacerse pasar por una membresía, inscripción o producto: esos tienen su
// precio en el catálogo y se cobran con Renovar membresía, Inscripción o Venta rápida. Así nadie cobra una membresía
// al precio que quiera. (Pedido de la dueña, 17/11/2026.) "Clase suelta", "Saldo de membresía"... siguen permitidos.
const sinTildes = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/\s+/g, ' ').trim();
async function revisarConceptoLibre(concepto) {
  const c = sinTildes(concepto);
  if (/^(membresia|inscripcion|renovacion)/.test(c)) {
    throw new AppError('Las membresías tienen su precio en el catálogo: cóbralas con "Renovar membresía" o en Inscripción, no con un pago libre.');
  }
  const { pool } = require('../config/db');
  const [planes] = await pool.query("SELECT nombre FROM membresias WHERE estado = 'Activo'");
  const [productos] = await pool.query("SELECT nombre FROM productos WHERE estado = 'Activo'");
  const usa = (n) => { const x = sinTildes(n); return x.length >= 3 && (c === x || c.startsWith(x + ' ')); };
  if (planes.some(p => usa(p.nombre))) throw new AppError('Esa membresía tiene su precio en el catálogo: cóbrala con "Renovar membresía".');
  if (productos.some(p => usa(p.nombre))) throw new AppError('Ese producto tiene su precio en la tienda: véndelo con "Venta rápida" (Productos).');
}

class PagoService {
  // Con ?pagina=N devuelve una página { filas, total, pagina, paginas }; sin ella, todos los pagos
  async getAll(query = {}) {
    const p = leerPaginacion(query);
    if (!p) return await PagoRepository.findAll();
    const fecha = (f) => (/^\d{4}-\d{2}-\d{2}$/.test(String(f || '')) ? String(f) : null); // Desde / Hasta del Historial
    const filtros = { rango: query.rango ? String(query.rango) : null, tipo: query.tipo ? String(query.tipo) : null, desde: fecha(query.desde), hasta: fecha(query.hasta) };
    const { filas, total } = await PagoRepository.buscarPagina({ ...p, ...filtros });
    const facturacion = require('./facturacion');
    await facturacion.marcarPagos(filas); // boleta/factura de cada pago y si se puede canjear
    const r = respuesta(filas, total, p);
    const fc = facturacion.config();
    r.canje = { facturas: fc.activo && fc.facturas }; // la ventana de canje ofrece factura solo si está habilitada
    if (query.resumen === '1') r.resumen = await PagoRepository.resumenLista({ ...p, ...filtros });
    if (query.meses === '1') r.meses = await PagoRepository.resumenMeses({ ...p, ...filtros });
    return r;
  }
  async getById(id) {
    return await PagoRepository.findById(id);
  }

  async create(data, usuarioId = null) {
    const datos = soloCampos(data, ['cliente_id', 'concepto', 'monto', 'metodo_pago', 'estado', 'comprobante']);
    const enPartes = datos.metodo_pago === 'Mixto';
    if (!datos.cliente_id) throw new AppError('Selecciona la clienta del pago.');
    datos.cliente_id = validar.entero(datos.cliente_id, { campo: 'La clienta', min: 1 });
    datos.concepto = validar.textoLibre(datos.concepto, { campo: 'El concepto', obligatorio: true, max: 200, real: true });
    if (!METODOS_PAGO.includes(datos.metodo_pago) && !enPartes) throw new AppError('Método de pago inválido.');
    datos.estado = datos.estado || 'Pagado';
    if (!ESTADOS_EDITABLES.includes(datos.estado)) throw new AppError('Estado inválido para un pago nuevo.');
    datos.monto = validarMonto(datos.monto);
    datos.concepto = String(datos.concepto).trim();
    await revisarConceptoLibre(datos.concepto);
    datos.registrado_por = usuarioId;
    // Número de operación (Yape, Plin, transferencia): solo si ya está pagado; uno Pendiente lo anota al cobrarlo
    const pagoPartes = require('../utils/pagoPartes');
    const cobro = await pagoPartes.metodoYPartes(datos.metodo_pago, data.partes, datos.monto,
      { canal: datos.estado === 'Pagado' ? 'Presencial' : 'Pendiente', operacion: data.operacion });
    datos.operacion = cobro.operacion;
    if (!enPartes) return await PagoRepository.create(datos);
    // Pago en partes (recepción): el pago y sus partes se guardan juntos
    const partes = cobro.partes;
    return await sequelize.transaction(async (t) => {
      const pago = await Pago.create(datos, { transaction: t });
      if (!pago.comprobante) await pago.update({ comprobante: require('./configWebService').numeroNotaVenta(pago.id) }, { transaction: t });
      await pagoPartes.guardarPartes((sql, params) => sequelize.query(sql, { replacements: params, transaction: t }), pago.id, partes);
      return pago;
    });
  }

  // Devuelve { antes, pago } para que el controlador registre qué cambió
  async update(id, data, usuarioId = null) {
    const pago = await Pago.findByPk(id);
    if (!pago) return null;
    const antes = pago.toJSON();

    if (pago.estado === 'Cancelado') throw new AppError('Un pago anulado no se puede editar.');

    if (pago.estado === 'Pagado') {
      // Un pago ya cobrado no cambia de monto, clienta ni método: se anula y se registra otro
      const bloqueados = ['monto', 'cliente_id', 'metodo_pago'].filter(c =>
        data[c] !== undefined && String(data[c]) !== String(pago[c]) && !(c === 'monto' && Number(data[c]) === Number(pago.monto))
      );
      if (bloqueados.length > 0) {
        throw new AppError('No se puede cambiar el monto, la clienta ni el método de un pago ya cobrado. Anúlalo y registra uno nuevo.');
      }
      if (data.estado !== undefined && data.estado !== 'Pagado') {
        throw new AppError('Un pago cobrado no puede volver a "Pendiente". Si hubo un error, anúlalo.');
      }
      const datos = soloCampos(data, ['concepto', 'comprobante']);
      if (datos.concepto !== undefined && datos.concepto !== pago.concepto) await revisarConceptoLibre(datos.concepto);
      await pago.update(datos);
      return { antes, pago };
    }

    // Pendiente: editable, y puede pasar a Pagado
    const datos = soloCampos(data, ['concepto', 'monto', 'metodo_pago', 'estado', 'comprobante']);
    if (datos.concepto !== undefined && datos.concepto !== pago.concepto) await revisarConceptoLibre(datos.concepto);
    if (datos.metodo_pago === pago.metodo_pago) delete datos.metodo_pago; // sin cambio
    if (datos.monto !== undefined) datos.monto = validarMonto(datos.monto);
    // Uno en partes ya tiene sus montos por método: para cambiarlos se anula y se registra otro
    if (pago.metodo_pago === 'Mixto' && ((datos.monto !== undefined && Number(datos.monto) !== Number(pago.monto)) || datos.metodo_pago !== undefined)) {
      throw new AppError('Este pago es en partes: para cambiar el monto o el método, anúlalo y registra uno nuevo.');
    }
    // Cobrar un pendiente en partes (ej.: 50 en Yape y 50 en efectivo): solo al pasarlo a Pagado
    const cobraEnPartes = datos.metodo_pago === 'Mixto' && (datos.estado || pago.estado) === 'Pagado';
    if (datos.metodo_pago !== undefined && !METODOS_PAGO.includes(datos.metodo_pago) && !cobraEnPartes) throw new AppError('Método de pago inválido.');
    if (datos.estado !== undefined && !ESTADOS_EDITABLES.includes(datos.estado)) throw new AppError('Para cancelar un pago usa "Anular".');
    // Pasa a Pagado con Yape, Plin o transferencia: el número de operación del comprobante
    const metodoFinal = datos.metodo_pago || pago.metodo_pago;
    if ((datos.estado || pago.estado) === 'Pagado' && metodoFinal !== 'Mixto') {
      const numeros = require('../utils/operacion');
      datos.operacion = numeros.limpiar(metodoFinal, data.operacion !== undefined ? data.operacion : pago.operacion);
      if (datos.operacion && datos.operacion !== pago.operacion) await numeros.noRepetidas([{ metodo: metodoFinal, operacion: datos.operacion }]);
    }
    // Se cobra hoy: entra a la caja de hoy (no a la del día en que se anotó como pendiente) y queda quién cobró
    if (datos.estado === 'Pagado' && pago.estado !== 'Pagado') {
      datos.fecha_pago = new Date();
      if (usuarioId) datos.registrado_por = usuarioId;
    }
    if (cobraEnPartes) {
      const pagoPartes = require('../utils/pagoPartes');
      const total = datos.monto !== undefined ? datos.monto : pago.monto;
      const cobro = await pagoPartes.metodoYPartes('Mixto', data.partes, total, { canal: 'Presencial' });
      datos.operacion = null;
      await sequelize.transaction(async (t) => {
        await pago.update(datos, { transaction: t });
        await pagoPartes.guardarPartes((sql, params) => sequelize.query(sql, { replacements: params, transaction: t }), pago.id, cobro.partes);
      });
      return { antes, pago };
    }
    await pago.update(datos);
    return { antes, pago };
  }

  // Anulación: el pago queda como 'Cancelado' (no se borra). Si era de una membresía, esta se cancela;
  // si era una venta de tienda, se devuelve el stock.
  async anular(id, motivo, usuarioId) {
    motivo = String(motivo || '').trim();
    if (motivo.length < 5) throw new AppError('Indica el motivo de la anulación (mínimo 5 caracteres).');

    const resultado = await sequelize.transaction(async (t) => {
      const pago = await Pago.findByPk(id, { transaction: t, lock: t.LOCK.UPDATE });
      if (!pago) throw new AppError('Pago no encontrado.', 404);
      if (pago.estado === 'Cancelado') throw new AppError('Este pago ya está anulado.');

      await pago.update({ estado: 'Cancelado', anulado_motivo: motivo.slice(0, 255), anulado_por: usuarioId, anulado_en: new Date() }, { transaction: t });

      let membresiaCancelada = null;
      // Si era el cobro de un cambio de membresía, la membresía vuelve a la anterior en vez de cancelarse
      const cambioDeshecho = await require('./renovacionService').deshacerCambio(pago, t);
      if (pago.membresia_id && !cambioDeshecho) {
        const m = await ClienteMembresia.findByPk(pago.membresia_id, { transaction: t });
        if (m && m.estado !== 'Cancelada') {
          await m.update({ estado: 'Cancelada', observaciones: `${m.observaciones ? m.observaciones + ' | ' : ''}Cancelada por anulación del pago ${pago.comprobante || '#' + pago.id}: ${motivo}` }, { transaction: t });
          membresiaCancelada = { id: m.id, tipo: m.tipo };
        }
      }

      const detalles = await sequelize.query(
        `SELECT vd.producto_id, vd.cantidad FROM ventas v JOIN ventas_detalle vd ON vd.venta_id = v.id WHERE v.pago_id = ?`,
        { replacements: [pago.id], type: QueryTypes.SELECT, transaction: t }
      );
      for (const d of detalles) {
        await sequelize.query('UPDATE productos SET stock = stock + ? WHERE id = ?', { replacements: [d.cantidad, d.producto_id], transaction: t });
      }

      // Cobrado en línea: devolver el dinero en la pasarela (si falla, no se anula nada)
      const reembolso = await require('./pagoOnlineService').reembolsarPago(pago, t);

      // Con boleta electrónica: se agrega su nota de crédito (la boleta nunca se borra)
      const notasCredito = await require('./facturacion').alAnular(pago, motivo, t);

      return { pago, membresiaCancelada, cambioDeshecho, stockDevuelto: detalles, reembolso, notasCredito };
    });
    // Era la inscripción de una amiga invitada: se quitan los días de "Trae a tu amiga"
    await require('./referidosService').revertirPorPago(Number(id)).catch(e => console.error('Trae a tu amiga (anulación):', e.message));
    return resultado;
  }
}

module.exports = new PagoService();
