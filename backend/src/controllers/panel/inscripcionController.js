const bitacoraService = require('../../services/bitacoraService');
const inscripcionService = require('../../services/inscripcionService');
const aceptacion = require('../../services/aceptacionTerminosService');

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

  // GET /api/inscripcion/terminos/pdf?nombre=&modo=firma|previo : términos para imprimir (y firmar) o leer
  async terminosPdf(req, res, next) {
    try {
      const modo = req.query.modo === 'previo' ? 'previo' : 'firma';
      const pdf = await require('../../services/pdfService').generarTerminosYCondiciones(String(req.query.nombre || '').slice(0, 150), { modo });
      res.type('application/pdf').set('Content-Disposition', 'inline; filename="Terminos_GIRLFIT.pdf"').send(pdf);
    } catch (e) { next(e); }
  }

  // GET /api/inscripcion/terminos/cartel : cartel A5 con QR a la página de términos (para el mostrador)
  async cartelTerminos(req, res, next) {
    try {
      const { url } = aceptacion.enlaceTerminos(req);
      const pdf = await require('../../services/pdfService').generarCartelTerminos(url);
      res.type('application/pdf').set('Content-Disposition', 'inline; filename="Cartel_Terminos_GIRLFIT.pdf"').send(pdf);
    } catch (e) { next(e); }
  }

  // GET /api/inscripcion/terminos/enlace : a dónde apunta el QR (y si solo funciona en esta PC)
  async enlaceTerminos(req, res) {
    res.json(aceptacion.enlaceTerminos(req));
  }

  // POST /api/inscripcion/terminos/codigo { correo, nombre } : términos + código al correo de la clienta o su apoderado
  async codigoTerminos(req, res, next) {
    try {
      const r = await aceptacion.enviarCodigo(req.body || {}, req.ip);
      await bitacoraService.desdeReq(req, 'CREACION', `Envió los términos con código de aceptación a ${r.correo}`, { modulo: 'inscripcion' });
      res.json(r);
    } catch (e) { next(e); }
  }
}
module.exports = new InscripcionController();
