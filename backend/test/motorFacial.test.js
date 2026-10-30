// Motor facial en un hilo aparte: mismos resultados que en el hilo principal y el servidor no se congela.
// Necesita los modelos (npm run descargar-modelos) y la foto de prueba models-ia/t1.jpg; sin ellos se omite
// (por ejemplo en GitHub, donde los modelos no se suben).
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MODELOS = path.join(__dirname, '../models-ia');
const FOTO = path.join(MODELOS, 't1.jpg');
const hay = fs.existsSync(path.join(MODELOS, 'buffalo_l/det_10g.onnx')) && fs.existsSync(path.join(MODELOS, 'buffalo_s/w600k_mbf.onnx')) && fs.existsSync(FOTO);
const OPCIONES = { paquete: 'hibrido', tamDeteccion: 640 };

describe('Motor facial en un hilo aparte', { skip: !hay && 'Sin los modelos faciales o la foto de prueba' }, () => {
  const { MotorInsightFace } = require('../src/services/facial/motorInsightFace');
  const { MotorEnHilo } = require('../src/services/facial/motorEnHilo');
  const { decodificarJPEG } = require('../src/services/facial');

  it('detecta los mismos rostros y da los mismos descriptores', async () => {
    const imagen = await decodificarJPEG(fs.readFileSync(FOTO));
    const directo = await new MotorInsightFace(OPCIONES).iniciar();
    const hilo = await new MotorEnHilo(OPCIONES).iniciar();
    try {
      const [a, b] = [await directo.detectar(imagen), await hilo.detectar(imagen)];
      assert.ok(a.length > 0, 'la foto de prueba tiene rostros');
      assert.equal(b.length, a.length);
      const [da, db] = [await directo.extraerDescriptores(imagen, a), await hilo.extraerDescriptores(imagen, b)];
      da.forEach((d, i) => {
        let s = 0; for (let k = 0; k < d.length; k++) s += d[k] * db[i][k];
        assert.ok(s > 0.9999, `rostro ${i}: parecido ${s}`);
      });
    } finally { await hilo.cerrar(); }
  });

  it('mientras analiza, el servidor sigue atendiendo (no se congela)', async () => {
    const imagen = await decodificarJPEG(fs.readFileSync(FOTO));
    const hilo = await new MotorEnHilo(OPCIONES).iniciar();
    try {
      await hilo.detectar(imagen); // calentar
      let maxLag = 0, ultimo = performance.now();
      const reloj = setInterval(() => { const t = performance.now(); maxLag = Math.max(maxLag, t - ultimo - 5); ultimo = t; }, 5);
      for (let i = 0; i < 5; i++) await hilo.extraerDescriptores(imagen, await hilo.detectar(imagen));
      clearInterval(reloj);
      assert.ok(maxLag < 60, `el servidor se congeló ${maxLag.toFixed(0)} ms`);
    } finally { await hilo.cerrar(); }
  });

  it('si el hilo se cae, avisa y las llamadas pendientes fallan (no quedan colgadas)', async () => {
    let cayo = null;
    const hilo = await new MotorEnHilo(OPCIONES, { alCaer: (e) => { cayo = e; } }).iniciar();
    const imagen = await decodificarJPEG(fs.readFileSync(FOTO));
    const pendiente = hilo.detectar(imagen);
    await hilo.hilo.terminate(); // se detiene a la fuerza
    await assert.rejects(pendiente);
    assert.ok(cayo, 'avisó la caída');
  });
});
