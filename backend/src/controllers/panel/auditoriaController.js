// Módulo de Auditoría: actividad de usuarios y verificación de pagos
const auditoria = require('../../services/auditoriaService');
const pagoOnlineService = require('../../services/pagoOnlineService');
const { enviarCSV } = require('../../utils/csv');

const { json: consulta } = require('../../utils/controlador');

module.exports = {
  actividad: consulta((req) => auditoria.listarActividad(req.query)),
  filtrosActividad: consulta(() => auditoria.opcionesFiltroActividad()),
  pagos: consulta((req) => auditoria.listarPagos(req.query)),
  transacciones: consulta((req) => auditoria.listarTransacciones(req.query)),
  monitorCaja: consulta((req) => auditoria.monitorCaja(req.query)),
  // Compara un pago en línea con lo que registra la pasarela
  verificarPago: consulta((req) => pagoOnlineService.verificarPago(req.params.id)),

  async exportarActividad(req, res, next) {
    try { enviarCSV(res, 'auditoria_actividad', await auditoria.exportarActividadCSV(req.query)); } catch (e) { next(e); }
  }
};
