const { Op } = require("sequelize");
const { sequelize, Pago, Cliente } = require("../models");
const { detalleMetodo } = require('../utils/pagoPartes');
// Tipo de cada pago (Ventas del panel): delivery, tienda (venta de productos), membresía u otro
const TIPO_PAGO = (a) => `(CASE WHEN EXISTS (SELECT 1 FROM ventas v WHERE v.pago_id = ${a}.id AND v.tipo_entrega = 'Delivery') THEN 'delivery'
  WHEN EXISTS (SELECT 1 FROM ventas v WHERE v.pago_id = ${a}.id) THEN 'tienda' WHEN ${a}.membresia_id IS NOT NULL THEN 'membresia' ELSE 'otro' END)`;
// Comprobante de Yape subido desde la app que espera revisión (para el botón "Revisar")
const YAPE_EN_REVISION = (a) => `(SELECT MAX(y.id) FROM comprobantes_yape y WHERE y.pago_id = ${a}.id AND y.estado = 'En revisión')`;
// Rango de fechas de la lista (hoy, ayer, últimos 7 días o este mes); cualquier otro valor = todos
const RANGOS = {
  hoy: (a) => `${a}.fecha_pago >= CURDATE()`,
  ayer: (a) => `${a}.fecha_pago >= CURDATE() - INTERVAL 1 DAY AND ${a}.fecha_pago < CURDATE()`,
  semana: (a) => `${a}.fecha_pago >= CURDATE() - INTERVAL 6 DAY`,
  mes: (a) => `${a}.fecha_pago >= DATE_FORMAT(CURDATE(), '%Y-%m-01')`
};
const TIPOS = ['membresia', 'tienda', 'delivery', 'otro'];
// Desde / Hasta (AAAA-MM-DD, ya validadas en el servicio): por rango de fecha_pago, así usa su índice
function entreFechas(a, desde, hasta) {
  const c = [];
  if (desde) c.push(`${a}.fecha_pago >= ${sequelize.escape(desde)}`);
  if (hasta) c.push(`${a}.fecha_pago < ${sequelize.escape(hasta)} + INTERVAL 1 DAY`);
  return c;
}
// Pago en partes: "Yape S/ 50.00 + Efectivo S/ 50.00" (null si es de un solo método)
const CON_DETALLE = { include: [[sequelize.literal(detalleMetodo('`Pago`')), 'metodo_detalle'], [sequelize.literal(TIPO_PAGO('`Pago`')), 'tipo'], [sequelize.literal(YAPE_EN_REVISION('`Pago`')), 'yape_id']] };

const { pool } = require('../config/db');

class PagoRepository {
  aPlano(p) {
    const obj = p.toJSON();
    obj.cliente_nombre = obj.Cliente?.nombre || null;
    obj.cliente_dni = obj.Cliente?.documento || null;
    obj.cliente_correo = obj.Cliente?.correo || null;
    return obj;
  }

  async findAll() {
    const pagos = await Pago.findAll({
      attributes: CON_DETALLE,
      include: [{ model: Cliente, attributes: ['id', 'nombre', 'correo', 'documento'] }],
      order: [['fecha_pago', 'DESC']]
    });
    return pagos.map(p => this.aPlano(p));
  }

  // Una página de pagos (búsqueda por clienta, DNI, comprobante, concepto, método o estado) y el total
  // rango: hoy | ayer | semana | mes (sin rango = todos). tipo: membresia | tienda | delivery | otro, o el estado
  // Pendiente ("Por validar") o Cancelado ("Anulados")
  async buscarPagina({ like, q, porPagina, offset, rango = null, tipo = null, desde = null, hasta = null }) {
    const where = q ? { [Op.or]: [
      { '$Cliente.nombre$': { [Op.like]: like } }, { '$Cliente.documento$': { [Op.like]: like } },
      { comprobante: { [Op.like]: like } }, { concepto: { [Op.like]: like } },
      { metodo_pago: { [Op.like]: like } }, { estado: { [Op.like]: like } },
      // Por número de operación (Yape, Plin, transferencia), también el de una parte: para revisar un comprobante
      { operacion: { [Op.like]: like } },
      sequelize.literal(`EXISTS (SELECT 1 FROM pagos_partes pp WHERE pp.pago_id = \`Pago\`.id AND pp.operacion LIKE ${sequelize.escape(like)})`)
    ] } : {};
    const extra = [];
    if (RANGOS[rango]) extra.push(sequelize.literal(RANGOS[rango]('`Pago`')));
    entreFechas('`Pago`', desde, hasta).forEach(c => extra.push(sequelize.literal(c)));
    if (TIPOS.includes(tipo)) extra.push(sequelize.literal(`${TIPO_PAGO('`Pago`')} = ${sequelize.escape(tipo)}`));
    if (tipo === 'Pendiente' || tipo === 'Cancelado') where.estado = tipo;
    if (extra.length) where[Op.and] = extra;
    const { rows, count } = await Pago.findAndCountAll({
      attributes: CON_DETALLE, where, include: [{ model: Cliente, attributes: ['id', 'nombre', 'correo', 'documento'] }],
      order: [['fecha_pago', 'DESC'], ['id', 'DESC']], limit: porPagina, offset, subQuery: false, distinct: true
    });
    return { filas: rows.map(p => this.aPlano(p)), total: count };
  }
  // Totales del rango (con la misma búsqueda): lo cobrado, lo que falta validar, los anulados y cuántos hay de cada tipo
  // Condiciones comunes de los resúmenes (misma búsqueda y fechas que la lista)
  condiciones({ q, like, rango = null, desde = null, hasta = null }) {
    const cond = ["1 = 1", ...entreFechas('p', desde, hasta)];
    const params = [];
    if (RANGOS[rango]) cond.push(RANGOS[rango]('p'));
    if (q) {
      cond.push(`(c.nombre LIKE ? OR c.documento LIKE ? OR p.comprobante LIKE ? OR p.concepto LIKE ? OR p.metodo_pago LIKE ? OR p.estado LIKE ? OR p.operacion LIKE ?
        OR EXISTS (SELECT 1 FROM pagos_partes pp WHERE pp.pago_id = p.id AND pp.operacion LIKE ?))`);
      params.push(like, like, like, like, like, like, like, like);
    }
    return { cond, params };
  }
  // Por mes (Historial de ventas): cuántos pagos y cuánto se cobró, con los mismos filtros, aunque la página muestre 10
  async resumenMeses(filtros) {
    const { cond, params } = this.condiciones(filtros);
    const [filas] = await pool.query(`SELECT DATE_FORMAT(p.fecha_pago, '%Y-%m') AS mes, COUNT(*) AS n, COALESCE(SUM(IF(p.estado = 'Pagado', p.monto, 0)), 0) AS cobrado
      FROM pagos p LEFT JOIN clientes c ON c.id = p.cliente_id WHERE ${cond.join(' AND ')} GROUP BY mes ORDER BY mes DESC`, params);
    return filas.map(f => ({ mes: f.mes, n: Number(f.n), cobrado: Math.round(Number(f.cobrado) * 100) / 100 }));
  }
  async resumenLista(filtros) {
    const { cond, params } = this.condiciones(filtros);
    const [filas] = await pool.query(`SELECT ${TIPO_PAGO('p')} AS tipo, p.estado, COUNT(*) AS n, COALESCE(SUM(p.monto), 0) AS total
      FROM pagos p LEFT JOIN clientes c ON c.id = p.cliente_id WHERE ${cond.join(' AND ')} GROUP BY tipo, p.estado`, params);
    const conteo = { todos: 0, membresia: 0, tienda: 0, delivery: 0, otro: 0, Pendiente: 0, Cancelado: 0 };
    const r = { cobrado: 0, pagos: 0, pendientes: 0, por_validar: 0, anulados: 0 };
    for (const f of filas) {
      const n = Number(f.n);
      conteo.todos += n; conteo[f.tipo] += n;
      if (f.estado === 'Pagado') { r.cobrado += Number(f.total); r.pagos += n; }
      if (f.estado === 'Pendiente') { conteo.Pendiente += n; r.pendientes += n; r.por_validar += Number(f.total); }
      if (f.estado === 'Cancelado') { conteo.Cancelado += n; r.anulados += n; }
    }
    r.cobrado = Math.round(r.cobrado * 100) / 100;
    r.por_validar = Math.round(r.por_validar * 100) / 100;
    return { conteo, ...r };
  }

  async findById(id) {
    return await Pago.findByPk(id, {
      include: [{ model: Cliente }]
    });
  }
  async create(data) {
    const pago = await Pago.create(data);
    if (!pago.comprobante) {
      const nv = require('../services/configWebService').numeroNotaVenta(pago.id);
      await pago.update({ comprobante: nv });
    }
    return pago;
  }
  // La edición y la anulación viven en PagoService (con reglas de negocio); los pagos no se borran.
}

module.exports = new PagoRepository();
