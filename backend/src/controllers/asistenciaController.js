const asistenciaService = require('../services/asistenciaService');
class AsistenciaController {
  async registrar(req, res) {
    try {
      const { cliente_id, metodo } = req.body;
      const resultado = await asistenciaService.registrarIngreso(cliente_id, metodo || 'Manual');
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
}
module.exports = new AsistenciaController();