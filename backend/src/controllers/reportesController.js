// Reportes (permiso: opción "reportes")
const reportes = require('../services/reportesService');
const avisos = require('../services/avisosService');
const bitacoraService = require('../services/bitacoraService');
const { enviarCSV } = require('../utils/csv');

const consulta = (fn) => async (req, res, next) => { try { res.json(await fn(req.query)); } catch (e) { next(e); } };

module.exports = {
  ingresos: consulta(reportes.ingresos),
  asistencias: consulta(reportes.asistencias),
  porVencer: consulta(reportes.porVencer),
  inactivas: consulta(reportes.inactivas),

  // GET /api/reportes/:reporte/exportar -> CSV para Excel
  async exportar(req, res, next) {
    try {
      const r = await reportes.exportar(req.params.reporte, req.query);
      if (!r) return res.status(404).json({ error: 'Reporte no encontrado' });
      enviarCSV(res, r.nombre, r.csv);
    } catch (e) { next(e); }
  },

  // POST /api/reportes/vencimientos/:membresiaId/recordar -> recordatorio manual por correo
  async recordarVencimiento(req, res, next) {
    try {
      const m = await avisos.enviarRecordatorioManual(req.params.membresiaId, req.session.userId);
      await bitacoraService.desdeReq(req, 'RECORDATORIO', `Envió recordatorio de vencimiento a ${m.nombre} (${m.correo})`,
        { modulo: 'reportes', entidad: 'clientes_membresias', entidad_id: m.membresia_id });
      res.json({ success: true });
    } catch (e) { next(e); }
  }
};
