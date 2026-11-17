const { Op, literal } = require("sequelize");
const { ClienteMembresia, Cliente } = require("../models");
const { pool } = require('../config/db');

// Situación de una membresía (igual que la pantalla de Membresías): anulada, vencida, congelada (congelamiento en
// curso), porvencer (vence en 7 días o menos) o vigente. a = la tabla clientes_membresias en la consulta
const SITUACION = (a) => `(CASE WHEN ${a}.estado = 'Cancelada' THEN 'anulada'
  WHEN ${a}.estado = 'Vencida' OR ${a}.fecha_vencimiento < CURDATE() THEN 'vencida'
  WHEN EXISTS (SELECT 1 FROM congelamientos g WHERE g.membresia_id = ${a}.id AND g.estado = 'Activo' AND g.desde <= CURDATE() AND g.hasta >= CURDATE()) THEN 'congelada'
  WHEN DATEDIFF(${a}.fecha_vencimiento, CURDATE()) <= 7 THEN 'porvencer' ELSE 'vigente' END)`;
const SITUACIONES = ['vigente', 'porvencer', 'vencida', 'congelada', 'anulada'];

class MembresiaRepository {
  // Las repetidas (duplicada_de) no se listan: son un borrado lógico
  async findAll() {
    return await ClienteMembresia.findAll({
      where: { duplicada_de: null },
      include: [{ model: Cliente }]
    });
  }
  // Una página de membresías (búsqueda por clienta, DNI, tipo o estado) y el total
  // situacion: una de SITUACIONES, o "activas" (vigente, por vencer o congelada)
  async buscarPagina({ like, q, porPagina, offset, situacion = null }) {
    const where = { duplicada_de: null, ...(q ? { [Op.or]: [
      { '$Cliente.nombre$': { [Op.like]: like } }, { '$Cliente.documento$': { [Op.like]: like } },
      { tipo: { [Op.like]: like } }, { estado: { [Op.like]: like } }
    ] } : {}) };
    const sit = SITUACION('`ClienteMembresia`');
    if (SITUACIONES.includes(situacion)) where[Op.and] = [literal(`${sit} = ${ClienteMembresia.sequelize.escape(situacion)}`)];
    if (situacion === 'activas') where[Op.and] = [literal(`${sit} IN ('vigente', 'porvencer', 'congelada')`)];
    const { rows, count } = await ClienteMembresia.findAndCountAll({
      where, include: [{ model: Cliente }], order: [['id', 'DESC']], limit: porPagina, offset, subQuery: false, distinct: true
    });
    return { filas: rows, total: count };
  }

  // Cuántas membresías hay en cada situación (con la misma búsqueda de la lista)
  async conteoSituaciones({ q, like }) {
    const [filas] = await pool.query(`SELECT ${SITUACION('m')} AS sit, COUNT(*) AS n FROM clientes_membresias m LEFT JOIN clientes c ON c.id = m.cliente_id
      WHERE m.duplicada_de IS NULL${q ? ' AND (c.nombre LIKE ? OR c.documento LIKE ? OR m.tipo LIKE ? OR m.estado LIKE ?)' : ''} GROUP BY sit`, q ? [like, like, like, like] : []);
    const conteo = Object.fromEntries(SITUACIONES.map(x => [x, 0]));
    filas.forEach(f => { conteo[f.sit] = Number(f.n); });
    conteo.activas = conteo.vigente + conteo.porvencer + conteo.congelada;
    conteo.todas = SITUACIONES.reduce((t, x) => t + conteo[x], 0);
    return conteo;
  }

  async findById(id) {
    return await ClienteMembresia.findByPk(id, {
      include: [{ model: Cliente }]
    });
  }
  async create(data) {
    return await ClienteMembresia.create(data);
  }
  async update(id, data) {
    const record = await ClienteMembresia.findByPk(id);
    if (record) {
      return await record.update(data);
    }
    return null;
  }
  async delete(id) {
    const record = await ClienteMembresia.findByPk(id);
    if (record) {
      // Borrado lógico: sus pagos siguen apuntando a ella (historial contable)
      await record.update({ estado: 'Cancelada' });
      return record;
    }
    return false;
  }
}

module.exports = new MembresiaRepository();
