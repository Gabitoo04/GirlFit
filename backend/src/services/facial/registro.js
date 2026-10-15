// =============================================
// GIRL FIT - Análisis facial para el REGISTRO (Inscripción / Clientes)
// =============================================
// Recibe un cuadro JPEG y devuelve cuántos rostros hay, la pose y, si la calidad es suficiente,
// el descriptor del rostro a registrar. (La asistencia en vivo usa WebSocket: sockets/asistenciaFacial.js)
const { AppError } = require('../../utils/errores');
const { CONFIG, obtenerMotor, decodificarJPEG, estimarPose, nombreModelo } = require('./index');

async function estado() {
  try {
    await obtenerMotor();
    return { listo: true, modelo: nombreModelo(), paquete: CONFIG.paquete };
  } catch (e) {
    console.error('[facial] Motor no disponible:', e.message);
    throw new AppError('El motor facial no está disponible: faltan los modelos. En el servidor ejecuta: npm run descargar-modelos', 503, { listo: false });
  }
}

async function analizar(jpeg) {
  if (!Buffer.isBuffer(jpeg) || jpeg.length === 0) throw new AppError('Imagen vacía');
  const motor = await obtenerMotor();
  const imagen = await decodificarJPEG(jpeg);
  const rostros = await motor.detectar(imagen);
  if (rostros.length === 0) return { rostros: 0, calidad: { ok: false, motivo: 'No se detecta rostro. Acércate a la cámara.' } };
  if (rostros.length > 1) return { rostros: rostros.length, calidad: { ok: false, motivo: 'Hay más de una persona en cámara. Solo debe aparecer la clienta.' } };

  const r = rostros[0];
  const ancho = r.box[2] - r.box[0];
  const { pose, yaw, pitch } = estimarPose(r.kps);
  let calidad = { ok: true };
  if (ancho < CONFIG.anchoMinimoRegistro) calidad = { ok: false, motivo: 'Rostro muy lejos. Acércate a la cámara.' };
  else if (r.score < CONFIG.scoreMinimoRegistro) calidad = { ok: false, motivo: 'Imagen poco clara. Mejora la iluminación.' };

  // kps: ojos, nariz y comisuras de la boca (el navegador dibuja con ellos la máscara del escaneo)
  const respuesta = { rostros: 1, box: r.box.map(Math.round), kps: r.kps.map(p => p.map(Math.round)), pose, yaw, pitch, calidad, ancho: imagen.width, alto: imagen.height };
  if (calidad.ok) {
    const [descriptor] = await motor.extraerDescriptores(imagen, [r]);
    respuesta.descriptor = Array.from(descriptor, x => +x.toFixed(6));
  }
  return respuesta;
}

module.exports = { estado, analizar };
