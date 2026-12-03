// =============================================
// GIRL FIT - Proveedor de facturación SIMULADO (pruebas automáticas y demostración)
// =============================================
// No se conecta a nada: guarda los comprobantes en memoria y los "acepta" al instante.
// Solo se permite en modo "pruebas". Para las pruebas se puede forzar un fallo o un rechazo.
const emitidos = new Map();
const forzar = { fallos: 0, rechazo: false, enviadoSinRespuesta: false };

const clave = (doc) => `${doc.tipo}|${doc.serie}-${doc.numero}`;

async function emitir(doc) {
  if (forzar.fallos > 0) { forzar.fallos--; throw new Error('Simulado: sin conexión con el proveedor.'); }
  if (doc.tipo === 'Nota de crédito' && !emitidos.has(`${doc.modifica.tipo || 'Boleta'}|${doc.modifica.serie}-${doc.modifica.numero}`)) {
    throw new Error('Simulado: la boleta que se quiere anular no existe.');
  }
  const estado = forzar.rechazo ? 'Rechazado' : forzar.enviadoSinRespuesta ? 'Enviado' : 'Aceptado';
  forzar.rechazo = false;
  const r = { estado, mensaje: estado === 'Rechazado' ? 'Simulado: rechazado por SUNAT (código 2800)' : `Simulado: ${doc.tipo} ${doc.serie}-${doc.numero} ${estado === 'Aceptado' ? 'aceptada' : 'recibida'}`, enlace_pdf: null, codigo_hash: 'simulado' };
  emitidos.set(clave(doc), { ...doc, ...r });
  return r;
}

async function consultar(doc) {
  const d = emitidos.get(clave(doc));
  if (!d) return { encontrado: false };
  if (d.estado === 'Enviado' && !forzar.enviadoSinRespuesta) d.estado = 'Aceptado'; // SUNAT ya respondió
  return { encontrado: true, total: d.total, estado: d.estado, mensaje: d.mensaje, enlace_pdf: null, codigo_hash: d.codigo_hash };
}

module.exports = { nombre: 'simulado', emitir, consultar, emitidos, forzar };
