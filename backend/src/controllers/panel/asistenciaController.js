const asistenciaService = require('../../services/asistenciaService');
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

  // POST /api/asistencias/:id/salida
  async registrarSalida(req, res, next) {
    try {
      const a = await asistenciaService.registrarSalida(req.params.id);
      await require('../../services/bitacoraService').desdeReq(req, 'MODIFICACION', `Registró la salida de ${a.nombre} (${a.salida})`, { modulo: 'asistencias', entidad: 'asistencias', entidad_id: a.id });
      res.json({ success: true, salida: a.salida });
    } catch (e) { next(e); }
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