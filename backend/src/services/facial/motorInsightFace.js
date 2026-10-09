// =============================================
// GIRL FIT - Motor facial InsightFace (SCRFD + ArcFace) sobre onnxruntime-node
// =============================================
// Pieza intercambiable: el resto del sistema solo usa
//   detectar(imagen)            -> [{ box, score, kps }]
//   extraerDescriptores(imagen, rostros) -> [Float32Array(512) normalizado]
// Para migrar a otro modelo (p. ej. YuNet + SFace) basta con otro archivo con la misma interfaz.
//
// LICENCIA: los modelos preentrenados de InsightFace son solo para uso NO comercial.
// Antes de alquilar el sistema hay que licenciarlos o cambiar de motor.
//
// "imagen" = { data: Uint8Array RGB intercalado (HWC), width, height }

const path = require('path');
const ort = require('onnxruntime-node');

const DIR_MODELOS = path.join(__dirname, '../../../models-ia');

const PAQUETES = {
  buffalo_s: { detector: 'buffalo_s/det_500m.onnx', reconocedor: 'buffalo_s/w600k_mbf.onnx' },
  buffalo_l: { detector: 'buffalo_l/det_10g.onnx', reconocedor: 'buffalo_l/w600k_r50.onnx' },
  // Detector robusto (no pierde rostros con gorra) + reconocedor rápido. Los descriptores son
  // compatibles con buffalo_s (mismo reconocedor), no con buffalo_l.
  hibrido: { detector: 'buffalo_l/det_10g.onnx', reconocedor: 'buffalo_s/w600k_mbf.onnx' }
};

// Puntos de referencia de ArcFace para alinear el rostro a 112x112 (ojos, nariz, comisuras)
const PLANTILLA_ARCFACE = [
  [38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366], [41.5493, 92.3655], [70.7299, 92.2041]
];
const TAM_ROSTRO = 112;
const STRIDES = [8, 16, 32];
const ANCLAS_POR_PUNTO = 2;

class MotorInsightFace {
  constructor({ paquete = 'buffalo_s', tamDeteccion = 640, umbralDeteccion = 0.5, umbralNms = 0.4, hilos = 0 } = {}) {
    if (!PAQUETES[paquete]) throw new Error(`Paquete de modelos desconocido: ${paquete}`);
    this.nombre = `insightface_${paquete}`; // Se guarda junto a cada patrón facial
    this.paquete = PAQUETES[paquete];
    this.tamDeteccion = tamDeteccion;
    this.umbralDeteccion = umbralDeteccion;
    this.umbralNms = umbralNms;
    // allow_spinning '0': detector y reconocedor se alternan en cada cuadro; con la espera activa
    // por defecto, los hilos de una sesión le roban CPU a la otra (medido: 6x más lento en un Ryzen 7 4700U).
    // logSeverityLevel 3: el reconocedor declara lote de 1 y ONNX avisaría en cada cuadro al usar lotes de 6.
    // hilos = 0 -> automático (fue lo más rápido en las pruebas).
    this.opcionesSesion = {
      graphOptimizationLevel: 'all',
      logSeverityLevel: 3,
      extra: { session: { intra_op: { allow_spinning: '0' } } },
      ...(hilos > 0 ? { intraOpNumThreads: hilos } : {})
    };
    this.cacheAnclas = new Map();
  }

  async iniciar() {
    this.detector = await ort.InferenceSession.create(path.join(DIR_MODELOS, this.paquete.detector), this.opcionesSesion);
    this.reconocedor = await ort.InferenceSession.create(path.join(DIR_MODELOS, this.paquete.reconocedor), this.opcionesSesion);
    return this;
  }

  // ---------- DETECCIÓN (SCRFD) ----------
  async detectar(imagen) {
    const T = this.tamDeteccion;
    // Escalar manteniendo proporción y rellenar con negro abajo/derecha (igual que InsightFace)
    const escala = Math.min(T / imagen.width, T / imagen.height);
    const nw = Math.round(imagen.width * escala);
    const nh = Math.round(imagen.height * escala);
    const entrada = new Float32Array(3 * T * T); // ceros = (0 - 127.5)/128 se corrige abajo
    entrada.fill(-127.5 / 128);
    const plano = T * T;
    const { data, width } = imagen;
    for (let y = 0; y < nh; y++) {
      const sy = Math.min(imagen.height - 1, Math.floor(y / escala));
      for (let x = 0; x < nw; x++) {
        const sx = Math.min(width - 1, Math.floor(x / escala));
        const si = (sy * width + sx) * 3;
        const di = y * T + x;
        entrada[di] = (data[si] - 127.5) / 128;
        entrada[plano + di] = (data[si + 1] - 127.5) / 128;
        entrada[2 * plano + di] = (data[si + 2] - 127.5) / 128;
      }
    }

    const salidas = await this.detector.run({ [this.detector.inputNames[0]]: new ort.Tensor('float32', entrada, [1, 3, T, T]) });
    const nombres = this.detector.outputNames; // [score8,16,32, bbox8,16,32, kps8,16,32]

    const candidatos = [];
    STRIDES.forEach((stride, i) => {
      const scores = salidas[nombres[i]].data;
      const boxes = salidas[nombres[i + 3]].data;
      const kps = salidas[nombres[i + 6]].data;
      const anclas = this._anclas(T, stride);
      for (let a = 0; a < scores.length; a++) {
        const score = scores[a];
        if (score < this.umbralDeteccion) continue;
        const cx = anclas[a * 2], cy = anclas[a * 2 + 1];
        const x1 = (cx - boxes[a * 4] * stride) / escala;
        const y1 = (cy - boxes[a * 4 + 1] * stride) / escala;
        const x2 = (cx + boxes[a * 4 + 2] * stride) / escala;
        const y2 = (cy + boxes[a * 4 + 3] * stride) / escala;
        const puntos = [];
        for (let k = 0; k < 5; k++) {
          puntos.push([(cx + kps[a * 10 + k * 2] * stride) / escala, (cy + kps[a * 10 + k * 2 + 1] * stride) / escala]);
        }
        candidatos.push({ box: [x1, y1, x2, y2], score, kps: puntos });
      }
    });
    return nms(candidatos, this.umbralNms);
  }

  _anclas(T, stride) {
    const clave = `${T}_${stride}`;
    if (!this.cacheAnclas.has(clave)) {
      const lado = Math.ceil(T / stride);
      const anclas = new Float32Array(lado * lado * ANCLAS_POR_PUNTO * 2);
      let i = 0;
      for (let y = 0; y < lado; y++) for (let x = 0; x < lado; x++) for (let a = 0; a < ANCLAS_POR_PUNTO; a++) {
        anclas[i++] = x * stride; anclas[i++] = y * stride;
      }
      this.cacheAnclas.set(clave, anclas);
    }
    return this.cacheAnclas.get(clave);
  }

  // ---------- RECONOCIMIENTO (ArcFace) ----------
  // Procesa todos los rostros en UN solo lote: con 5-6 personas es mucho más rápido que uno por uno
  async extraerDescriptores(imagen, rostros) {
    if (rostros.length === 0) return [];
    const n = rostros.length;
    const plano = TAM_ROSTRO * TAM_ROSTRO;
    const lote = new Float32Array(n * 3 * plano);
    rostros.forEach((r, i) => alinearRostro(imagen, r.kps, lote, i * 3 * plano));

    const salida = await this.reconocedor.run({
      [this.reconocedor.inputNames[0]]: new ort.Tensor('float32', lote, [n, 3, TAM_ROSTRO, TAM_ROSTRO])
    });
    const datos = salida[this.reconocedor.outputNames[0]].data;
    const dim = datos.length / n;
    const descriptores = [];
    for (let i = 0; i < n; i++) descriptores.push(normalizar(datos.slice(i * dim, (i + 1) * dim)));
    return descriptores;
  }
}

// Transformación de similitud (escala + rotación + traslación) por mínimos cuadrados
// de los 5 puntos del rostro a la plantilla ArcFace; luego muestreo bilineal a 112x112.
function alinearRostro(imagen, kps, destino, offset) {
  let msx = 0, msy = 0, mdx = 0, mdy = 0;
  for (let i = 0; i < 5; i++) { msx += kps[i][0]; msy += kps[i][1]; mdx += PLANTILLA_ARCFACE[i][0]; mdy += PLANTILLA_ARCFACE[i][1]; }
  msx /= 5; msy /= 5; mdx /= 5; mdy /= 5;
  let num1 = 0, num2 = 0, den = 0;
  for (let i = 0; i < 5; i++) {
    const sx = kps[i][0] - msx, sy = kps[i][1] - msy;
    const dx = PLANTILLA_ARCFACE[i][0] - mdx, dy = PLANTILLA_ARCFACE[i][1] - mdy;
    num1 += sx * dx + sy * dy;
    num2 += sx * dy - sy * dx;
    den += sx * sx + sy * sy;
  }
  const a = num1 / den, b = num2 / den;              // destino = [a -b; b a] * origen + t
  const tx = mdx - (a * msx - b * msy);
  const ty = mdy - (b * msx + a * msy);
  const inv = 1 / (a * a + b * b);                    // inversa para ir de destino a origen

  const { data, width, height } = imagen;
  const plano = TAM_ROSTRO * TAM_ROSTRO;
  for (let v = 0; v < TAM_ROSTRO; v++) {
    for (let u = 0; u < TAM_ROSTRO; u++) {
      const px = u - tx, py = v - ty;
      const x = inv * (a * px + b * py);
      const y = inv * (-b * px + a * py);
      const di = offset + v * TAM_ROSTRO + u;
      const x0 = Math.floor(x), y0 = Math.floor(y);
      if (x0 < 0 || y0 < 0 || x0 >= width - 1 || y0 >= height - 1) {
        destino[di] = destino[plano + di] = destino[2 * plano + di] = 0; // fuera de la imagen = gris medio
        continue;
      }
      const fx = x - x0, fy = y - y0;
      const i00 = (y0 * width + x0) * 3, i10 = i00 + 3, i01 = i00 + width * 3, i11 = i01 + 3;
      for (let c = 0; c < 3; c++) {
        const val = data[i00 + c] * (1 - fx) * (1 - fy) + data[i10 + c] * fx * (1 - fy)
                  + data[i01 + c] * (1 - fx) * fy + data[i11 + c] * fx * fy;
        destino[c * plano + di] = (val - 127.5) / 127.5;
      }
    }
  }
}

function normalizar(v) {
  let s = 0;
  for (let i = 0; i < v.length; i++) s += v[i] * v[i];
  const n = Math.sqrt(s) || 1;
  const out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) out[i] = v[i] / n;
  return out;
}

function iou(a, b) {
  const x1 = Math.max(a[0], b[0]), y1 = Math.max(a[1], b[1]);
  const x2 = Math.min(a[2], b[2]), y2 = Math.min(a[3], b[3]);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const areaA = (a[2] - a[0]) * (a[3] - a[1]), areaB = (b[2] - b[0]) * (b[3] - b[1]);
  return inter / (areaA + areaB - inter || 1);
}

function nms(candidatos, umbral) {
  candidatos.sort((p, q) => q.score - p.score);
  const elegidos = [];
  for (const c of candidatos) {
    if (elegidos.every(e => iou(e.box, c.box) < umbral)) elegidos.push(c);
  }
  return elegidos;
}

module.exports = { MotorInsightFace };
