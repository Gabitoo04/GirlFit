// Acceso a datos del Libro de Reclamaciones
const { pool } = require('../config/db');

const CAMPOS = `id, codigo, cliente_id, tipo, nombre, documento_tipo, documento, domicilio, telefono, correo, menor, apoderado,
  bien_tipo, monto, bien_descripcion, detalle, pedido, estado, respuesta, respondido_en,
  DATE_FORMAT(fecha_limite, '%Y-%m-%d') AS fecha_limite, creado_en`;

module.exports = {
  // El código correlativo sale del id (LR-AAAA-000001) dentro de la misma transacción
  async crear(datos) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [r] = await conn.query('INSERT INTO libro_reclamaciones SET ?', [{ ...datos, codigo: 'T' + require('crypto').randomBytes(9).toString('hex') }]);
      const codigo = `LR-${new Date().getFullYear()}-${String(r.insertId).padStart(6, '0')}`;
      await conn.query('UPDATE libro_reclamaciones SET codigo = ? WHERE id = ?', [codigo, r.insertId]);
      await conn.commit();
      return { id: r.insertId, codigo };
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  },
  async socia(dni) {
    const [[c]] = await pool.query("SELECT id FROM clientes WHERE documento = ? AND estado <> 'Eliminado'", [dni]);
    return c ? c.id : null;
  },
  async listar() {
    const [filas] = await pool.query(`SELECT ${CAMPOS}, (SELECT u.nombre FROM usuarios u WHERE u.id = respondido_por) AS respondido_por
      FROM libro_reclamaciones ORDER BY estado = 'Respondido', creado_en DESC`);
    return filas;
  },
  async buscar(id) {
    const [[f]] = await pool.query(`SELECT ${CAMPOS} FROM libro_reclamaciones WHERE id = ?`, [id]);
    return f || null;
  },
  async responder(id, respuesta, usuarioId) {
    const [r] = await pool.query(
      "UPDATE libro_reclamaciones SET respuesta = ?, estado = 'Respondido', respondido_por = ?, respondido_en = NOW() WHERE id = ? AND estado = 'Pendiente'",
      [respuesta, usuarioId, id]);
    return r.affectedRows > 0;
  }
};
