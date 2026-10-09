// =============================================
// GIRL FIT - Servicio facial (configuración + motor compartido)
// =============================================
// Configurable por .env:
//   FACIAL_PAQUETE = hibrido | buffalo_s | buffalo_l   (por defecto: hibrido, ver benchmark)
//   FACIAL_TAM     = tamaño de detección (por defecto 640)
//   FACIAL_UMBRAL  = similitud mínima para reconocer (por defecto 0.40)
const sharp = require('sharp');
const { MotorInsightFace } = require('./motorInsightFace');

const CONFIG = {
  paquete: process.env.FACIAL_PAQUETE || 'hibrido',
  tamDeteccion: parseInt(process.env.FACIAL_TAM, 10) || 640,
  umbral: parseFloat(process.env.FACIAL_UMBRAL) || 0.40,
  // Por encima de esto, un rostro nuevo se considera "ya registrado" a otra clienta
  umbralDuplicado: 0.50,
  // Calidad mínima para registrar un patrón
  anchoMinimoRegistro: 80,
  scoreMinimoRegistro: 0.6
};

let motorPromise = null;

// Un solo motor para todo el servidor (los modelos ocupan ~200 MB en memoria)
function obtenerMotor() {
  if (!motorPromise) {
    motorPromise = new MotorInsightFace({ paquete: CONFIG.paquete, tamDeteccion: CONFIG.tamDeteccion })
      .iniciar()
      .catch(e => { motorPromise = null; throw e; });
  }
  return motorPromise;
}

// Nombre que se guarda en patrones_faciales.modelo. El reconocedor define la compatibilidad:
// "hibrido" y "buffalo_s" comparten reconocedor (w600k_mbf), así que sus patrones son intercambiables.
function nombreModelo() {
  return CONFIG.paquete === 'buffalo_l' ? 'arcface_r50' : 'arcface_mbf';
}

async function decodificarJPEG(buffer) {
  const { data, info } = await sharp(buffer).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

// Pose aproximada con los 5 puntos (ojos, nariz, comisuras), en coordenadas de la imagen SIN espejo.
//   yaw > 0: la persona gira hacia SU izquierda;  pitch bajo: mira arriba; alto: mira abajo
function estimarPose(kps) {
  const [ojoA, ojoB, nariz, bocaA, bocaB] = kps;
  const ojosX = (ojoA[0] + ojoB[0]) / 2, ojosY = (ojoA[1] + ojoB[1]) / 2;
  const bocaY = (bocaA[1] + bocaB[1]) / 2;
  const distOjos = Math.hypot(ojoB[0] - ojoA[0], ojoB[1] - ojoA[1]) || 1;
  const yaw = (nariz[0] - ojosX) / distOjos;
  const pitch = (nariz[1] - ojosY) / ((bocaY - ojosY) || 1);

  let pose = 'FRENTE';
  if (yaw > 0.18) pose = 'IZQUIERDA';
  else if (yaw < -0.18) pose = 'DERECHA';
  else if (pitch < 0.42) pose = 'ARRIBA';
  else if (pitch > 0.68) pose = 'ABAJO';
  return { pose, yaw: +yaw.toFixed(3), pitch: +pitch.toFixed(3) };
}

module.exports = { CONFIG, obtenerMotor, nombreModelo, decodificarJPEG, estimarPose };
