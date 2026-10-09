// =============================================
// GIRL FIT - Prueba de velocidad y precisión del motor facial
// Uso:  node tools/benchmark-facial.js [ruta_imagen_grupal.jpg]
// =============================================
const path = require('path');
const sharp = require('sharp');
const { MotorInsightFace } = require('../src/services/facial/motorInsightFace');

const IMAGEN = process.argv[2] || path.join(__dirname, '../models-ia/t1.jpg');
const REPETICIONES = 20;

async function cargarRGB(entrada) {
  const { data, info } = await sharp(entrada).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

const coseno = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const media = (xs) => xs.reduce((p, c) => p + c, 0) / xs.length;
const p95 = (xs) => [...xs].sort((p, q) => p - q)[Math.floor(xs.length * 0.95) - 1] ?? xs[xs.length - 1];
const centro = (box) => [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];

// Empareja rostros de dos imágenes por cercanía del centro (la imagen B puede estar escalada)
function emparejar(rostrosA, rostrosB, escalaB) {
  return rostrosA.map(ra => {
    const [ax, ay] = centro(ra.box);
    let mejor = -1, dist = Infinity;
    rostrosB.forEach((rb, j) => {
      const [bx, by] = centro(rb.box);
      const d = Math.hypot(bx / escalaB - ax, by / escalaB - ay);
      if (d < dist) { dist = d; mejor = j; }
    });
    const ancho = ra.box[2] - ra.box[0];
    return dist < ancho * 0.5 ? mejor : -1;
  });
}

// Simula una gorra: franja oscura desde arriba de la frente hasta las cejas + sombra sobre los ojos
function ponerGorra(imagen, rostros) {
  const data = Buffer.from(imagen.data);
  const { width, height } = imagen;
  for (const r of rostros) {
    const [x1, y1, x2, y2] = r.box;
    const h = y2 - y1, w = x2 - x1;
    const ojosY = (r.kps[0][1] + r.kps[1][1]) / 2;
    const narizY = r.kps[2][1];
    const viseraFin = ojosY - (narizY - ojosY) * 0.45;      // cubre frente y cejas
    for (let y = Math.max(0, Math.floor(y1 - h * 0.3)); y < Math.min(height, narizY); y++) {
      for (let x = Math.max(0, Math.floor(x1 - w * 0.15)); x < Math.min(width, x2 + w * 0.15); x++) {
        const i = (y * width + x) * 3;
        const factor = y < viseraFin ? 0 : 0.55;             // visera negra, sombra 55%
        for (let c = 0; c < 3; c++) data[i + c] = y < viseraFin ? 25 : Math.round(data[i + c] * factor);
      }
    }
  }
  return { data, width, height };
}

async function medirVelocidad(motor, jpeg) {
  const t = { decodificar: [], detectar: [], descriptores: [], total: [] };
  let rostros = [];
  for (let i = 0; i < REPETICIONES + 3; i++) {
    const t0 = performance.now();
    const img = await cargarRGB(jpeg);
    const t1 = performance.now();
    rostros = await motor.detectar(img);
    const t2 = performance.now();
    await motor.extraerDescriptores(img, rostros);
    const t3 = performance.now();
    if (i >= 3) { // las 3 primeras calientan el motor
      t.decodificar.push(t1 - t0); t.detectar.push(t2 - t1); t.descriptores.push(t3 - t2); t.total.push(t3 - t0);
    }
  }
  return { rostros: rostros.length, t };
}

async function medirPrecision(motor, imgOriginal, jpegOriginal) {
  const rostros = await motor.detectar(imgOriginal);
  const desc = await motor.extraerDescriptores(imgOriginal, rostros);

  // a) Misma persona, otra "foto": 70% del tamaño, más oscura, JPEG calidad 40
  const escala = 0.7;
  const jpegVar = await sharp(jpegOriginal).resize(Math.round(imgOriginal.width * escala)).modulate({ brightness: 0.75 }).jpeg({ quality: 40 }).toBuffer();
  const imgVar = await cargarRGB(jpegVar);
  const rostrosVar = await motor.detectar(imgVar);
  const descVar = await motor.extraerDescriptores(imgVar, rostrosVar);

  // b) Gorra simulada sobre la imagen original
  const imgGorra = ponerGorra(imgOriginal, rostros);
  const rostrosGorra = await motor.detectar(imgGorra);
  const descGorra = await motor.extraerDescriptores(imgGorra, rostrosGorra);

  const evaluar = (descB, pares) => {
    const genuinas = [], impostoras = [];
    let aciertos = 0, perdidos = 0;
    pares.forEach((j, i) => {
      if (j < 0) { perdidos++; return; }
      const sims = desc.map(d => coseno(d, descB[j]));
      genuinas.push(sims[i]);
      sims.forEach((s, k) => { if (k !== i) impostoras.push(s); });
      if (sims.indexOf(Math.max(...sims)) === i) aciertos++;
    });
    return {
      aciertos, perdidos, total: pares.length,
      simMismaPersona: genuinas.length ? Math.min(...genuinas) : NaN,
      simOtraPersonaMax: impostoras.length ? Math.max(...impostoras) : NaN
    };
  };

  return {
    variante: evaluar(descVar, emparejar(rostros, rostrosVar, escala)),
    gorra: evaluar(descGorra, emparejar(rostros, rostrosGorra, 1)),
    descriptores: desc
  };
}

// Comparar 6 rostros contra 500 clientas x 5 patrones (2500 vectores de 512)
function medirComparacion(descriptoresReales) {
  const dim = descriptoresReales[0].length;
  const total = 500 * 5;
  const base = new Float32Array(total * dim);
  for (let i = 0; i < base.length; i++) base[i] = Math.random() - 0.5;
  for (let r = 0; r < total; r++) { // normalizar
    let s = 0; for (let k = 0; k < dim; k++) s += base[r * dim + k] ** 2;
    s = Math.sqrt(s); for (let k = 0; k < dim; k++) base[r * dim + k] /= s;
  }
  const tiempos = [];
  for (let rep = 0; rep < 50; rep++) {
    const t0 = performance.now();
    for (const q of descriptoresReales) {
      let mejor = -1, idx = -1;
      for (let r = 0; r < total; r++) {
        let s = 0; const o = r * dim;
        for (let k = 0; k < dim; k++) s += q[k] * base[o + k];
        if (s > mejor) { mejor = s; idx = r; }
      }
    }
    tiempos.push(performance.now() - t0);
  }
  return media(tiempos.slice(5));
}

(async () => {
  const fs = require('fs');
  const jpeg = fs.readFileSync(IMAGEN);
  const img = await cargarRGB(jpeg);
  console.log(`Imagen: ${path.basename(IMAGEN)} (${img.width}x${img.height}) · CPU: ${require('os').cpus()[0].model.trim()} · ${require('os').cpus().length} hilos\n`);

  const configuraciones = [
    { paquete: 'buffalo_s', tamDeteccion: 640 },
    { paquete: 'buffalo_s', tamDeteccion: 480 },
    { paquete: 'buffalo_s', tamDeteccion: 320 },
    { paquete: 'buffalo_s', tamDeteccion: 640, umbralDeteccion: 0.35 },
    { paquete: 'hibrido', tamDeteccion: 640 },
    { paquete: 'hibrido', tamDeteccion: 480 },
    { paquete: 'buffalo_l', tamDeteccion: 640 },
    { paquete: 'buffalo_l', tamDeteccion: 480 }
  ];

  const filas = [];
  let descriptoresParaComparar = null;
  for (const cfg of configuraciones) {
    const motor = await new MotorInsightFace(cfg).iniciar();
    const { rostros, t } = await medirVelocidad(motor, jpeg);
    const prec = await medirPrecision(motor, img, jpeg);
    descriptoresParaComparar = descriptoresParaComparar || prec.descriptores;
    filas.push({
      config: `${cfg.paquete} @${cfg.tamDeteccion}${cfg.umbralDeteccion ? ' umbral ' + cfg.umbralDeteccion : ''}`,
      rostros,
      'decodif ms': media(t.decodificar).toFixed(1),
      'detección ms': media(t.detectar).toFixed(1),
      'descriptores ms': media(t.descriptores).toFixed(1),
      'total ms (p95)': `${media(t.total).toFixed(0)} (${p95(t.total).toFixed(0)})`,
      'cuadros/s': (1000 / media(t.total)).toFixed(1),
      'otra foto: aciertos': `${prec.variante.aciertos}/${prec.variante.total}`,
      'otra foto: sim mín misma / máx otra': `${prec.variante.simMismaPersona.toFixed(2)} / ${prec.variante.simOtraPersonaMax.toFixed(2)}`,
      'gorra: aciertos (no detectados)': `${prec.gorra.aciertos}/${prec.gorra.total} (${prec.gorra.perdidos})`,
      'gorra: sim mín misma / máx otra': `${prec.gorra.simMismaPersona.toFixed(2)} / ${prec.gorra.simOtraPersonaMax.toFixed(2)}`
    });
    console.log(`✔ ${cfg.paquete} @${cfg.tamDeteccion}`);
  }

  console.log('\n=== RESULTADOS ===');
  for (const f of filas) {
    console.log(`\n[${f.config}]`);
    for (const [k, v] of Object.entries(f)) if (k !== 'config') console.log(`  ${k.padEnd(38)} ${v}`);
  }

  const msComparar = medirComparacion(descriptoresParaComparar);
  console.log(`\nComparar ${descriptoresParaComparar.length} rostros contra 500 clientas x 5 patrones: ${msComparar.toFixed(2)} ms`);
})().catch(e => { console.error(e); process.exit(1); });
