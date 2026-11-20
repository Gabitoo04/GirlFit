// Acceso a datos de clientas (Sequelize + consultas puntuales)
const { Op, literal } = require('sequelize');
const { Cliente } = require('../models');
const { pool } = require('../config/db');

// Estado de la membresía de una clienta (columna "Estado" y filtros de Clientes), según su última membresía no cancelada:
// Congelada (congelamiento en curso), Por vencer (activa y vence en 7 días o menos), Activa, Vencida o Sin membresía.
// alias = la tabla clientes en la consulta
const ULTIMA = (alias) => `(SELECT cm.id FROM clientes_membresias cm WHERE cm.cliente_id = ${alias}.id AND cm.estado <> 'Cancelada'
  ORDER BY cm.fecha_vencimiento DESC, cm.id DESC LIMIT 1)`;
const ESTADO_MEMBRESIA = (alias) => `(SELECT CASE
    WHEN cm.id IS NULL THEN 'Sin membresía'
    WHEN EXISTS (SELECT 1 FROM congelamientos g WHERE g.membresia_id = cm.id AND g.estado = 'Activo' AND g.desde <= CURDATE() AND g.hasta >= CURDATE()) THEN 'Congelada'
    WHEN cm.estado = 'Activa' AND cm.fecha_vencimiento >= CURDATE() THEN IF(DATEDIFF(cm.fecha_vencimiento, CURDATE()) <= 7, 'Por vencer', 'Activa')
    ELSE 'Vencida' END
  FROM (SELECT 1) uno LEFT JOIN clientes_membresias cm ON cm.id = ${ULTIMA(alias)})`;
const ESTADOS_MEMBRESIA = ['Activa', 'Por vencer', 'Vencida', 'Congelada', 'Sin membresía'];

class ClienteRepository {
  async findAll() {
    return await Cliente.findAll({ where: { estado: { [Op.ne]: 'Eliminado' } }, order: [['id', 'DESC']] });
  }

  // Una página de clientas (búsqueda por DNI, nombre, celular o correo) y el total
  // activos: solo las activas (buscadores de Asistencias, Pagos, Membresías y Productos)
  // id: una clienta puntual (el buscador muestra la ya elegida aunque no esté entre las 10 primeras)
  // membresia: solo las clientas con ese estado de membresía (ESTADOS_MEMBRESIA)
  async buscarPagina({ like, q, porPagina, offset, activos = false, id = null, membresia = null }) {
    const where = { estado: activos ? 'Activo' : { [Op.ne]: 'Eliminado' } };
    if (id) where.id = id;
    if (q) where[Op.or] = ['documento', 'nombre', 'telefono', 'correo'].map(c => ({ [c]: { [Op.like]: like } }));
    if (ESTADOS_MEMBRESIA.includes(membresia)) where[Op.and] = [literal(`${ESTADO_MEMBRESIA('`Cliente`')} = ${Cliente.sequelize.escape(membresia)}`)];
    const { rows, count } = await Cliente.findAndCountAll({ where, order: [['id', 'DESC']], limit: porPagina, offset });
    return { filas: rows, total: count };
  }

  // Cuántas clientas hay en cada estado de membresía (con la misma búsqueda de la lista)
  async conteoMembresias({ q, like }) {
    const [filas] = await pool.query(`SELECT ${ESTADO_MEMBRESIA('c')} AS estado_m, COUNT(*) AS n FROM clientes c
      WHERE c.estado <> 'Eliminado'${q ? ' AND (c.documento LIKE ? OR c.nombre LIKE ? OR c.telefono LIKE ? OR c.correo LIKE ?)' : ''} GROUP BY estado_m`, q ? [like, like, like, like] : []);
    const conteo = Object.fromEntries(ESTADOS_MEMBRESIA.map(e => [e, 0]));
    filas.forEach(f => { conteo[f.estado_m] = Number(f.n); });
    return conteo;
  }

  // Membresía actual (la última no cancelada), su estado y la última visita de cada clienta de la página
  async resumenMembresias(ids) {
    if (!ids.length) return new Map();
    const [filas] = await pool.query(`SELECT c.id, cm.tipo AS membresia, DATE_FORMAT(cm.fecha_vencimiento, '%Y-%m-%d') AS vence,
        DATEDIFF(cm.fecha_vencimiento, CURDATE()) AS dias_restantes, ${ESTADO_MEMBRESIA('c')} AS estado_membresia,
        (SELECT MAX(a.fecha_hora) FROM asistencias a WHERE a.cliente_id = c.id AND a.estado = 'Ingreso Exitoso') AS ultima_visita,
        (SELECT UNIX_TIMESTAMP(f.actualizado_en) FROM fotos_perfil f WHERE f.cliente_id = c.id AND f.foto IS NOT NULL) AS foto_version
      FROM clientes c LEFT JOIN clientes_membresias cm ON cm.id = ${ULTIMA('c')} WHERE c.id IN (?)`, [ids]);
    return new Map(filas.map(f => [f.id, f]));
  }

  async findById(id) {
    return await Cliente.findByPk(id);
  }

  // Solo compara los campos informados: { correo: null } sería "correo IS NULL" y encontraría a cualquiera sin correo
  async findByDocumentoOrCorreo(documento, correo, excluirId = null) {
    const criterios = [];
    if (documento) criterios.push({ documento });
    if (correo) criterios.push({ correo });
    if (criterios.length === 0) return null;
    const where = { [Op.or]: criterios };
    if (excluirId) where.id = { [Op.ne]: excluirId };
    return await Cliente.findOne({ where });
  }

  async create(data) {
    return await Cliente.create(data);
  }

  async update(id, data) {
    const cliente = await this.findById(id);
    if (!cliente) return null;
    return await cliente.update(data);
  }

  async logicalDelete(id) {
    const cliente = await this.findById(id);
    if (!cliente) return null;
    return await cliente.update({ estado: 'Eliminado' });
  }

  // Cantidad de patrones faciales (del modelo activo y de modelos anteriores) y de huellas por clienta
  // ids: solo esas clientas (una página); sin ids, todas
  async conteosBiometria(modeloActivo, ids = null) {
    if (ids && !ids.length) return { patrones: [], huellas: [] };
    const filtro = ids ? 'WHERE cliente_id IN (?)' : '';
    const [patrones] = await pool.query(
      `SELECT cliente_id, SUM(modelo = ?) AS actuales, SUM(modelo <> ?) AS antiguos FROM patrones_faciales ${filtro} GROUP BY cliente_id`,
      ids ? [modeloActivo, modeloActivo, ids] : [modeloActivo, modeloActivo]);
    const [huellas] = await pool.query(`SELECT cliente_id, COUNT(*) AS c FROM credenciales_huella_clientes ${filtro} GROUP BY cliente_id`, ids ? [ids] : []);
    return { patrones, huellas };
  }

  // Cancela las membresías activas de una clienta; devuelve las que estaban activas
  async cancelarMembresiasActivas(clienteId, motivo) {
    const [activas] = await pool.query("SELECT id, tipo FROM clientes_membresias WHERE cliente_id = ? AND estado = 'Activa'", [clienteId]);
    if (activas.length) {
      await pool.query(
        "UPDATE clientes_membresias SET estado = 'Cancelada', observaciones = CONCAT(IFNULL(CONCAT(observaciones, ' | '), ''), ?) WHERE cliente_id = ? AND estado = 'Activa'",
        [motivo, clienteId]);
    }
    return activas;
  }
}

module.exports = new ClienteRepository();
