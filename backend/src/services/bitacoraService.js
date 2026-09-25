const { pool } = require('../config/db');

class BitacoraService {
  async registrar(usuario_id, accion, descripcion) {
    if (!usuario_id) return; // Si no hay usuario en sesión, ignorar
    try {
      await pool.execute(
        'INSERT INTO bitacora (usuario_id, accion, descripcion) VALUES (?, ?, ?)',
        [usuario_id, accion, descripcion]
      );
    } catch (error) {
      console.error('Error registrando en bitácora:', error);
    }
  }
}

module.exports = new BitacoraService();
