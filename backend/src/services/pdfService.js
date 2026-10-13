const PDFDocument = require('pdfkit');
const legal = require('./legalService');

class PdfService {
  /**
   * Genera el PDF de Términos y Condiciones
   * Retorna un Buffer
   */
  async generarTerminosYCondiciones(nombreCliente) {
    return new Promise((resolve, reject) => {
      try {
        const doc = new PDFDocument({ margin: 50 });
        const buffers = [];

        doc.on('data', buffers.push.bind(buffers));
        doc.on('end', () => resolve(Buffer.concat(buffers)));

        // Encabezado
        doc.fontSize(22).font('Helvetica-Bold').text('GIRL FIT', { align: 'center' });
        doc.fontSize(10).font('Helvetica').text('Exclusivo para mujeres', { align: 'center' });
        doc.moveDown(2);

        // Título
        doc.fontSize(14).font('Helvetica-Bold').text('TÉRMINOS Y CONDICIONES DEL SERVICIO', { align: 'center' });
        doc.fontSize(8).font('Helvetica').fillColor('#666666').text(`Versión ${legal.VERSION} · actualizada el ${legal.ACTUALIZADO}`, { align: 'center' }).fillColor('black');
        doc.moveDown();

        // Contenido (el mismo texto publicado en la página web: legalService)
        doc.fontSize(10).font('Helvetica').text(`Bienvenida ${nombreCliente}. Al inscribirte aceptaste estos términos; también puedes leerlos en la página web, junto con la Política de privacidad.`, { align: 'justify' });
        doc.moveDown();
        for (const seccion of legal.terminos()) {
          doc.font('Helvetica-Bold').text(seccion.titulo);
          doc.font('Helvetica');
          for (const parrafo of seccion.texto) doc.text(parrafo, { align: 'justify' });
          doc.moveDown(0.6);
        }
        doc.moveDown(2);

        // Firma electrónica
        doc.font('Helvetica-Bold').text('Documento Aceptado Electrónicamente', { align: 'center' });
        doc.font('Helvetica').text(`Socia: ${nombreCliente}`, { align: 'center' });
        const fecha = new Date().toLocaleDateString('es-PE', { year: 'numeric', month: 'long', day: 'numeric' });
        doc.text(`Fecha de aceptación: ${fecha}`, { align: 'center' });

        doc.end();
      } catch (error) {
        reject(error);
      }
    });
  }

  /**
   * Genera el PDF de Declaración de Responsabilidad
   * Retorna un Buffer
   */
  // consentido: resultado de consentimientoService.validarDatos (null si no registró biometría)
  async generarDeclaracionResponsabilidad(nombreCliente, documento, consentido = null) {
    return new Promise((resolve, reject) => {
      try {
        const doc = new PDFDocument({ margin: 50 });
        const buffers = [];

        doc.on('data', buffers.push.bind(buffers));
        doc.on('end', () => resolve(Buffer.concat(buffers)));

        // Encabezado
        doc.fontSize(22).font('Helvetica-Bold').text('GIRL FIT', { align: 'center' });
        doc.fontSize(10).font('Helvetica').text('Exclusivo para mujeres', { align: 'center' });
        doc.moveDown(2);

        // Título
        doc.fontSize(14).font('Helvetica-Bold').text('DECLARACIÓN DE SALUD Y RIESGOS DEL EJERCICIO', { align: 'center' });
        doc.moveDown();

        // Asume los riesgos propios del ejercicio, sin liberar al gimnasio de su responsabilidad (Código Civil art. 1328)
        const [primero, ...resto] = legal.RESPONSABILIDAD;
        doc.fontSize(10).font('Helvetica').text(`Yo, ${nombreCliente}, identificada con DNI ${documento}, ${primero}`, { align: 'justify' });
        for (const parrafo of resto) { doc.moveDown(0.6); doc.text(parrafo, { align: 'justify' }); }

        if (consentido) {
          const { TEXTO, TEXTO_MENOR, VERSION } = require('./consentimientoService');
          doc.moveDown();
          doc.fontSize(11).font('Helvetica-Bold').text('AUTORIZACIÓN PARA EL TRATAMIENTO DE DATOS BIOMÉTRICOS', { align: 'center' });
          doc.moveDown(0.5);
          doc.fontSize(10).font('Helvetica');
          for (const parrafo of TEXTO) { doc.text(parrafo, { align: 'justify' }); doc.moveDown(0.4); }
          if (consentido.esMenor) {
            const a = consentido.apoderado;
            doc.text(`${TEXTO_MENOR} Otorgado por: ${a.nombre}, DNI ${a.documento} (${a.parentesco}). Edad de la menor: ${consentido.edad} años.`, { align: 'justify' });
          }
          doc.fontSize(8).fillColor('#666666').text(`Versión del texto: ${VERSION}`, { align: 'right' }).fillColor('black');
        }
        doc.moveDown(4);

        // Zona de Firma Simulada (Garabato/Sello)
        doc.moveTo(150, doc.y).lineTo(450, doc.y).stroke();
        doc.moveDown();
        if (consentido && consentido.esMenor) {
          doc.font('Helvetica-Bold').text(consentido.apoderado.nombre, { align: 'center' });
          doc.font('Helvetica').text(`DNI: ${consentido.apoderado.documento} · ${consentido.apoderado.parentesco} de ${nombreCliente} (DNI ${documento})`, { align: 'center' });
        } else {
          doc.font('Helvetica-Bold').text(nombreCliente, { align: 'center' });
          doc.font('Helvetica').text(`DNI: ${documento}`, { align: 'center' });
        }
        
        doc.moveDown();
        doc.fontSize(8).text('Firma validada electrónicamente mediante registro biométrico facial/dactilar en sede.', { align: 'center', color: '#666666' });

        doc.end();
      } catch (error) {
        reject(error);
      }
    });
  }
}

module.exports = new PdfService();
