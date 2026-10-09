// Reportes (permiso: opción "reportes")
const express = require('express');
const router = express.Router();
const reportes = require('../services/reportesService');
const avisos = require('../services/avisosService');
const bitacoraService = require('../services/bitacoraService');
const { generarCSV, enviarCSV } = require('../utils/csv');

const responder = (fn) => async (req, res, next) => { try { res.json(await fn(req.query)); } catch (e) { next(e); } };

router.get('/ingresos', responder(reportes.ingresos));
router.get('/asistencias', responder(reportes.asistencias));
router.get('/por-vencer', responder(reportes.porVencer));
router.get('/inactivas', responder(reportes.inactivas));

// Exportaciones a Excel (CSV)
router.get('/:reporte/exportar', async (req, res, next) => {
  try {
    const q = req.query;
    let nombre, csv;
    switch (req.params.reporte) {
      case 'ingresos': {
        const d = await reportes.ingresos(q);
        nombre = 'reporte_ingresos';
        csv = generarCSV([[d.agrupar === 'mes' ? 'Mes' : 'Día', r => r.periodo], ['Pagos', r => r.cantidad], ['Total S/', r => Number(r.total).toFixed(2)]], d.porPeriodo);
        break;
      }
      case 'asistencias': {
        const d = await reportes.asistencias(q);
        nombre = 'reporte_asistencias';
        csv = generarCSV([['Día', r => r.dia], ['Ingresos', r => r.ingresos], ['Denegados', r => r.denegados]], d.porDia);
        break;
      }
      case 'por-vencer': {
        const d = await reportes.porVencer(q);
        nombre = 'reporte_por_vencer';
        csv = generarCSV([['Clienta', r => r.nombre], ['DNI', r => r.documento], ['Teléfono', r => r.telefono], ['Correo', r => r.correo],
          ['Membresía', r => r.tipo], ['Vence', r => r.vence], ['Días restantes', r => r.dias_restantes], ['Último aviso', r => r.ultimo_aviso]], d.filas);
        break;
      }
      case 'inactivas': {
        const d = await reportes.inactivas(q);
        nombre = 'reporte_clientas_inactivas';
        csv = generarCSV([['Clienta', r => r.nombre], ['DNI', r => r.documento], ['Teléfono', r => r.telefono], ['Correo', r => r.correo],
          ['Membresía vence', r => r.vence], ['Última asistencia', r => r.ultima_asistencia || 'Nunca'], ['Días sin venir', r => r.dias_sin_venir ?? '-']], d.filas);
        break;
      }
      default:
        return res.status(404).json({ error: 'Reporte no encontrado' });
    }
    enviarCSV(res, nombre, csv);
  } catch (e) { next(e); }
});

// Recordatorio manual de vencimiento por correo
router.post('/vencimientos/:membresiaId/recordar', async (req, res, next) => {
  try {
    const m = await avisos.enviarRecordatorioManual(req.params.membresiaId, req.session.userId);
    await bitacoraService.desdeReq(req, 'RECORDATORIO', `Envió recordatorio de vencimiento a ${m.nombre} (${m.correo})`,
      { modulo: 'reportes', entidad: 'clientes_membresias', entidad_id: m.membresia_id });
    res.json({ success: true });
  } catch (e) { next(e); }
});

module.exports = router;
