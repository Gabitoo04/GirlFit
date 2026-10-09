const bitacoraService = require('../services/bitacoraService');
const inscripcionService = require('../services/inscripcionService');
class InscripcionController {
  async inscribir(req, res) {
    try {
      const cliente = await inscripcionService.procesarInscripcionCompleta(req.body);
      await bitacoraService.registrar(req.session.userId, 'CREACION', 'Procesó inscripción rápida para: ' + req.body.nombre);
      res.json({ success: true, cliente_id: cliente.id });
    } catch (error) {
      const validaciones = ['ya pertenece', 'obligatorio', 'método de pago', 'plan de membresía'];
      if (error.message && validaciones.some(v => error.message.includes(v))) {
        return res.status(400).json({ error: error.message });
      }
      if (error.name === 'SequelizeUniqueConstraintError') {
        return res.status(400).json({ error: 'El documento o correo ya existen en el sistema.' });
      }
      console.error(error);
      res.status(500).json({ error: 'Error procesando la inscripción' });
    }
  }
}
module.exports = new InscripcionController();