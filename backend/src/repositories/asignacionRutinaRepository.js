// Acceso a datos de las rutinas asignadas a clientas (cliente_rutinas)
const { pool } = require('../config/db');

const CAMPOS = `a.id, a.cliente_id, a.rutina_id, a.estado, a.observaciones, DATE_FORMAT(a.desde, '%Y-%m-%d') AS desde,
  DATE_FORMAT(a.hasta, '%Y-%m-%d') AS hasta, DATE_FORMAT(a.vence, '%Y-%m-%d') AS vence, c.nombre AS cliente, c.documento, r.nombre AS rutina, u.nombre AS asignado_por`;
const UNIONES = `FROM cliente_rutinas a JOIN clientes c ON c.id = a.cliente_id JOIN rutinas r ON r.id = a.rutina_id
  LEFT JOIN usuarios u ON u.id = a.asignado_por`;

module.exports = {
  async listar({ rutinaId, clienteId, soloActivas }) {
    const filtros = ["c.estado <> 'Eliminado'"], valores = [];
    if (rutinaId) { filtros.push('a.rutina_id = ?'); valores.push(rutinaId); }
    if (clienteId) { filtros.push('a.cliente_id = ?'); valores.push(clienteId); }
    if (soloActivas) filtros.push("a.estado = 'Activa'");
    const [filas] = await pool.query(`SELECT ${CAMPOS} ${UNIONES} WHERE ${filtros.join(' AND ')} ORDER BY a.estado, a.desde DESC, a.id DESC`, valores);
    return filas;
  },
  async buscar(id) {
    const [[f]] = await pool.query(`SELECT ${CAMPOS} ${UNIONES} WHERE a.id = ?`, [id]);
    return f || null;
  },
  // Asigna en una transacción: la rutina activa anterior de la clienta queda finalizada (una sola activa)
  async asignar({ clienteId, rutinaId, desde, vence, observaciones, usuarioId }) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query("SELECT id FROM clientes WHERE id = ? FOR UPDATE", [clienteId]);
      await conn.query("UPDATE cliente_rutinas SET estado = 'Finalizada', hasta = ? WHERE cliente_id = ? AND estado = 'Activa'", [desde, clienteId]);
      const [r] = await conn.query('INSERT INTO cliente_rutinas SET ?', [{ cliente_id: clienteId, rutina_id: rutinaId, desde, vence, observaciones, asignado_por: usuarioId || null }]);
      await conn.commit();
      return r.insertId;
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  },
  async finalizar(id, hasta) {
    const [r] = await pool.query("UPDATE cliente_rutinas SET estado = 'Finalizada', hasta = ? WHERE id = ? AND estado = 'Activa'", [hasta, id]);
    return r.affectedRows > 0;
  },
  // Al eliminar una rutina, sus asignaciones activas terminan
  async finalizarDeRutina(rutinaId, hasta) {
    await pool.query("UPDATE cliente_rutinas SET estado = 'Finalizada', hasta = ? WHERE rutina_id = ? AND estado = 'Activa'", [hasta, rutinaId]);
  },
  async conteoPorRutina() {
    const [filas] = await pool.query(`SELECT a.rutina_id, COUNT(*) AS n FROM cliente_rutinas a JOIN clientes c ON c.id = a.cliente_id
      WHERE a.estado = 'Activa' AND c.estado <> 'Eliminado' GROUP BY a.rutina_id`);
    return new Map(filas.map(f => [f.rutina_id, Number(f.n)]));
  },
  // Rutina activa de una clienta con sus ejercicios (Clientes: clic en el nombre)
  async activaDe(clienteId) {
    const [[r]] = await pool.query(
      `SELECT r.nombre, r.dias_semana, r.grupos_musculares, r.ejercicios, a.observaciones, DATE_FORMAT(a.desde, '%d/%m/%Y') AS desde, DATE_FORMAT(a.vence, '%d/%m/%Y') AS vence
       FROM cliente_rutinas a JOIN rutinas r ON r.id = a.rutina_id
       WHERE a.cliente_id = ? AND a.estado = 'Activa' ORDER BY a.id DESC LIMIT 1`, [clienteId]);
    return r || null;
  },
  // Rutina activa de cada clienta (para la lista de Clientes)
  async activasPorCliente(ids = null) {
    if (ids && !ids.length) return new Map();
    const [filas] = await pool.query(
      `SELECT a.cliente_id, r.nombre FROM cliente_rutinas a JOIN rutinas r ON r.id = a.rutina_id WHERE a.estado = 'Activa'${ids ? ' AND a.cliente_id IN (?)' : ''}`, ids ? [ids] : []);
    return new Map(filas.map(f => [f.cliente_id, f.nombre]));
  },
  async clientaActiva(id) {
    const [[c]] = await pool.query("SELECT id, nombre, correo, apoderado_correo, apoderado_nombre FROM clientes WHERE id = ? AND estado = 'Activo'", [id]);
    return c || null;
  },
  // Buscador de clientas para asignar (sin requerir el permiso del módulo Clientes)
  async buscarClientas(texto) {
    const like = `%${texto}%`;
    const [filas] = await pool.query(
      `SELECT c.id, c.nombre, c.documento, c.correo, r.nombre AS rutina_actual
       FROM clientes c LEFT JOIN cliente_rutinas a ON a.cliente_id = c.id AND a.estado = 'Activa' LEFT JOIN rutinas r ON r.id = a.rutina_id
       WHERE c.estado = 'Activo' AND (c.nombre LIKE ? OR c.documento LIKE ?) ORDER BY c.nombre LIMIT 15`, [like, like]);
    return filas;
  }
};
