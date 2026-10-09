// Pasarela de pagos: configuración para el formulario de pago y tokenización (solo simulador)
const express = require('express');
const router = express.Router();
const { obtenerPasarela } = require('../services/pasarela');

router.get('/config', (req, res, next) => {
  try {
    const p = obtenerPasarela();
    res.json({ proveedor: p.nombre, modo_prueba: !!p.modoPrueba, datos_prueba: p.datosDePrueba ? p.datosDePrueba() : null });
  } catch (e) { next(e); }
});

// En una pasarela real esto lo hace el formulario del proveedor en el navegador (la tarjeta nunca pasa por
// nuestro servidor). El simulador solo acepta tarjetas de prueba y no guarda ni registra el número.
router.post('/tokenizar', (req, res, next) => {
  try {
    const p = obtenerPasarela();
    if (!p.tokenizar) return res.status(404).json({ error: 'La pasarela configurada tokeniza en el navegador.' });
    res.json(p.tokenizar(req.body || {}));
  } catch (e) { next(e); }
});

module.exports = router;
