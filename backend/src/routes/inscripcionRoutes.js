const express = require('express');
const router = express.Router();
const inscripcionController = require('../controllers/inscripcionController');
const { requireRole } = require('../middlewares/authMiddleware');

router.post('/', requireRole('Admin', 'Recepcionista'), inscripcionController.inscribir);

module.exports = router;