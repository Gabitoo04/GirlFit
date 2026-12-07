const bitacoraService = require('../../services/bitacoraService');
const inscripcionService = require('../../services/inscripcionService');
const aceptacion = require('../../services/aceptacionTerminosService');
const huella = require('../../services/huellaService');
const huellaWeb = require('./huellaController');
const { AppError } = require('../../utils/errores');

class InscripcionController {
  async inscribir(req, res, next) {
    try {
      // Huella tomada antes con el lector (POST /api/inscripcion/huella), solo si es del mismo DNI del formulario
      const p = req.session.huellaInscripcion;
      const huellaLeida = p && p.documento === String(req.body.documento || '').trim() ? p.cred : null;
      const { cliente } = await inscripcionService.procesarInscripcionCompleta(
        { ...req.body, huella: huellaLeida, huella_capturada: !!huellaLeida }, req.session.userId, { ip: req.ip });
      req.session.huellaInscripcion = undefined;
      await bitacoraService.desdeReq(req, 'CREACION', 'Procesó inscripción rápida para: ' + req.body.nombre, { modulo: 'inscripcion', entidad: 'clientes', entidad_id: cliente.id, detalle: { plan: req.body.membresia_tipo, metodo_pago: req.body.metodo_pago } });
      res.json({ success: true, cliente_id: cliente.id });
    } catch (error) {
      next(error); // validaciones 400 y patrones faciales: manejador central
    }
  }

  // GET /api/inscripcion/terminos/pdf?nombre=&modo=firma|previo : términos para imprimir (y firmar) o leer
  // Huella con el lector del equipo (la clienta aún no existe: queda en la sesión hasta guardar la inscripción)
  async opcionesHuella(req, res, next) {
    try {
      const documento = String((req.body || {}).documento || '').trim();
      if (!documento) throw new AppError('Escribe primero el DNI de la clienta.');
      if (await huella.huellaDelOtroLado({ clienteDni: documento })) throw new AppError('Ya tiene su huella registrada como personal del gimnasio: con esa misma huella marca su ingreso, no hace falta otra.', 409);
      const opciones = await huella.opcionesRegistro(huellaWeb.rpID(req), { nombre: (req.body || {}).nombre, documento });
      req.session.webauthnRegistro = { challenge: opciones.challenge, documento };
      res.json(opciones);
    } catch (e) { next(e); }
  }

  async leerHuella(req, res, next) {
    try {
      const pedido = req.session.webauthnRegistro;
      req.session.webauthnRegistro = undefined; // un solo uso
      if (!pedido || !pedido.documento) throw new AppError('Primero pide la huella al lector.');
      const cred = await huella.verificarRegistro({ respuesta: req.body, challenge: pedido.challenge, origin: huellaWeb.origin(req), rpID: huellaWeb.rpID(req) });
      req.session.huellaInscripcion = { documento: pedido.documento, cred };
      res.json({ success: true });
    } catch (e) { next(e); }
  }

  async terminosPdf(req, res, next) {
    try {
      const modo = req.query.modo === 'previo' ? 'previo' : 'firma';
      const pdf = await require('../../services/pdfService').generarTerminosYCondiciones(String(req.query.nombre || '').slice(0, 150), { modo });
      res.type('application/pdf').set('Content-Disposition', `inline; filename="Terminos_${require('../../utils/marca').marcaArchivo()}.pdf"`).send(pdf);
    } catch (e) { next(e); }
  }

  // GET /api/inscripcion/terminos/cartel : cartel A5 con QR a la página de términos (para el mostrador)
  async cartelTerminos(req, res, next) {
    try {
      const { url } = aceptacion.enlaceTerminos(req);
      const pdf = await require('../../services/pdfService').generarCartelTerminos(url);
      res.type('application/pdf').set('Content-Disposition', `inline; filename="Cartel_Terminos_${require('../../utils/marca').marcaArchivo()}.pdf"`).send(pdf);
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
