// Seguridad: el PIN de autorización del día para anular notas de venta. Solo lo ve el perfil Administrador.
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const { json } = require('../../utils/controlador');
const pin = require('../../services/pinAnulacionService');

router.use((req, res, next) => {
  if (!req.session || !req.session.userId) return res.status(401).json({ error: 'No autorizado. Inicia sesión.' });
  if (req.session.userPerfil !== 'Admin') return res.status(403).json({ error: 'Solo el Administrador ve el PIN de autorización.' });
  next();
});
router.get('/pin-anulacion', json(async () => pin.actual()));

module.exports = router;
