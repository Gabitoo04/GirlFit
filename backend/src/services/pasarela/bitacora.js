// Deja en la bitácora los cobros en línea rechazados o reembolsados automáticamente
const bitacoraService = require('../bitacoraService');

async function registrarRechazo(req, error, modulo, que) {
  const extra = error && error.extra;
  if (!extra || !extra.transaccion_id) return; // el error no llegó a la pasarela (validación previa)
  const texto = extra.rechazado
    ? `Cobro en línea RECHAZADO (${que}): ${error.message}`
    : `Cobro en línea ${extra.reembolsado ? 'REEMBOLSADO automáticamente' : 'SIN REEMBOLSAR'} (${que}): ${error.message}`;
  await bitacoraService.desdeReq(req, 'PAGO_EN_LINEA', texto,
    { modulo, entidad: 'transacciones_pasarela', entidad_id: extra.transaccion_id, detalle: { codigo: extra.codigo || null } });
}

module.exports = { registrarRechazo };
