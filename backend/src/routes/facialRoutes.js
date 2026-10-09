// =============================================
// GIRL FIT - Análisis facial para el REGISTRO (Inscripción / Clientes)
// =============================================
// El navegador envía un cuadro JPEG; el servidor devuelve cuántos rostros hay, la pose
// y, si la calidad es suficiente, el descriptor del rostro a registrar.
// (La asistencia en vivo usa WebSocket: ver sockets/asistenciaFacial.js)
const express = require('express');
const router = express.Router();
const { requireOpcion } = require('../middlewares/authMiddleware');
const { CONFIG, obtenerMotor, decodificarJPEG, estimarPose, nombreModelo } = require('../services/facial');

router.get('/estado', requireOpcion('inscripcion', 'clientes', 'asistencia_live'), async (req, res) => {
  try {
    await obtenerMotor();
    res.json({ listo: true, modelo: nombreModelo(), paquete: CONFIG.paquete });
  } catch (e) {
    console.error('[facial] Motor no disponible:', e.message);
    res.status(503).json({ listo: false, error: 'El motor facial no está disponible: faltan los modelos. En el servidor ejecuta: npm run descargar-modelos' });
  }
});

router.post('/analizar',
  requireOpcion('inscripcion', 'clientes'),
  express.raw({ type: ['image/jpeg', 'application/octet-stream'], limit: '3mb' }),
  async (req, res) => {
    try {
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) return res.status(400).json({ error: 'Imagen vacía' });
      const motor = await obtenerMotor();
      const imagen = await decodificarJPEG(req.body);
      const rostros = await motor.detectar(imagen);

      if (rostros.length === 0) return res.json({ rostros: 0, calidad: { ok: false, motivo: 'No se detecta rostro. Acércate a la cámara.' } });
      if (rostros.length > 1) return res.json({ rostros: rostros.length, calidad: { ok: false, motivo: 'Hay más de una persona en cámara. Solo debe aparecer la clienta.' } });

      const r = rostros[0];
      const ancho = r.box[2] - r.box[0];
      const { pose, yaw, pitch } = estimarPose(r.kps);
      let calidad = { ok: true };
      if (ancho < CONFIG.anchoMinimoRegistro) calidad = { ok: false, motivo: 'Rostro muy lejos. Acércate a la cámara.' };
      else if (r.score < CONFIG.scoreMinimoRegistro) calidad = { ok: false, motivo: 'Imagen poco clara. Mejora la iluminación.' };

      const respuesta = { rostros: 1, box: r.box.map(Math.round), pose, yaw, pitch, calidad, ancho: imagen.width, alto: imagen.height };
      if (calidad.ok) {
        const [descriptor] = await motor.extraerDescriptores(imagen, [r]);
        respuesta.descriptor = Array.from(descriptor, x => +x.toFixed(6));
      }
      res.json(respuesta);
    } catch (e) {
      console.error('[facial] Error analizando imagen:', e);
      res.status(500).json({ error: 'Error procesando la imagen' });
    }
  }
);

module.exports = router;
