const asistenciaService = require('../services/asistenciaService');
class AsistenciaController {
  async registrar(req, res) {
    try {
      const { cliente_id, metodo } = req.body;
      if (!cliente_id) return res.status(400).json({ error: 'Falta el cliente', success: false });
      const resultado = await asistenciaService.registrarIngreso(cliente_id, metodo || 'Manual');
      if (resultado.estado === 'Duplicado') {
        return res.status(409).json({ error: resultado.notas, success: false, yaRegistrado: true });
      }
      if (resultado.estado === 'Denegado') {
        return res.status(403).json({ error: resultado.notas, success: false });
      }
      res.json({ success: true, mensaje: resultado.notas });
    } catch (error) {
      res.status(500).json({ error: 'Error registrando asistencia' });
    }
  }

  async listarHoy(req, res) {
    try {
      const lista = await asistenciaService.obtenerAsistenciasHoy();
      res.json(lista);
    } catch (error) {
      res.status(500).json({ error: 'Error obteniendo asistencias' });
    }
  }

  async obtenerPatronesTodos(req, res) {
    try {
      const { pool } = require('../config/db');
      const [rows] = await pool.execute(`
        SELECT p.cliente_id, c.nombre, p.descriptor_json 
        FROM patrones_faciales p
        JOIN clientes c ON p.cliente_id = c.id
        WHERE c.estado != 'Eliminado'
      `);
      
      // Agrupar por cliente
      const map = {};
      for (const row of rows) {
        if (!map[row.cliente_id]) {
          map[row.cliente_id] = { cliente_id: row.cliente_id, nombre: row.nombre, patrones: [] };
        }
        try {
          const arr = JSON.parse(row.descriptor_json);
          map[row.cliente_id].patrones.push(arr);
        } catch(e){}
      }
      
      res.json(Object.values(map));
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Error obteniendo patrones' });
    }
  }
}
module.exports = new AsistenciaController();