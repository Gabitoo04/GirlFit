const express = require('express');
const router = express.Router();
const ventaController = require('../controllers/ventaController');
const { requireRole } = require('../middlewares/authMiddleware');

router.post('/', requireRole('Admin', 'Recepcionista'), ventaController.procesar);
router.get('/historial', requireRole('Admin', 'Recepcionista'), ventaController.misCompras);

module.exports = router;