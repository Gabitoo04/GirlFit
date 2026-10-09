const bitacoraService = require('../services/bitacoraService');
const inscripcionService = require('../services/inscripcionService');

class InscripcionController {
  async inscribir(req, res, next) {
    try {
      const { cliente } = await inscripcionService.procesarInscripcionCompleta(req.body, req.session.userId, { ip: req.ip });
      await bitacoraService.desdeReq(req, 'CREACION', 'Procesó inscripción rápida para: ' + req.body.nombre, { modulo: 'inscripcion', entidad: 'clientes', entidad_id: cliente.id, detalle: { plan: req.body.membresia_tipo, metodo_pago: req.body.metodo_pago } });
      res.json({ success: true, cliente_id: cliente.id });
    } catch (error) {
      next(error); // validaciones 400 y patrones faciales: manejador central
    }
  }
}
module.exports = new InscripcionController();
