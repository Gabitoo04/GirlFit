const express = require('express');
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const perfilController = require('../../controllers/panel/perfilController');
const { requireOpcion } = require('../../middlewares/authMiddleware');

router.get('/opciones', requireOpcion('perfiles'), perfilController.listarOpciones); // Debe ir antes de /:id si existiera
// El módulo Usuarios necesita la lista para asignar perfil al staff
router.get('/', requireOpcion('perfiles', 'usuarios'), perfilController.listar);
router.post('/', requireOpcion('perfiles'), perfilController.crear);
router.put('/:id', requireOpcion('perfiles'), perfilController.actualizar);
router.delete('/:id', requireOpcion('perfiles'), perfilController.eliminar);

module.exports = router;
