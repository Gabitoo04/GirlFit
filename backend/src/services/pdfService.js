const PDFDocument = require('pdfkit');
const legal = require('./legalService');

class PdfService {
  /**
   * Genera el PDF de Términos y Condiciones
   * Retorna un Buffer
   */
  // modo: 'aceptado' (copia tras inscribirse), 'previo' (para leer antes de aceptar, va con el código)
  //       o 'firma' (hoja impresa con líneas para la firma de la clienta o su apoderado)
  async generarTerminosYCondiciones(nombreCliente, { modo = 'aceptado' } = {}) {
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
        const intro = modo === 'aceptado'
          ? `Bienvenida ${nombreCliente}. Al inscribirte aceptaste estos términos; también puedes leerlos en la página web, junto con la Política de privacidad.`
          : `${nombreCliente ? nombreCliente + ': lee' : 'Lee'} estos términos antes de aceptarlos. Si la inscripción es de una menor de edad, los acepta su madre, padre o tutor. También están en la página web, junto con la Política de privacidad.`;
        doc.fontSize(10).font('Helvetica').text(intro, { align: 'justify' });
        doc.moveDown();
        for (const seccion of legal.terminos()) {
          doc.font('Helvetica-Bold').text(seccion.titulo);
          doc.font('Helvetica');
          for (const parrafo of seccion.texto) doc.text(parrafo, { align: 'justify' });
          doc.moveDown(0.6);
        }
        doc.moveDown(2);

        const fecha = new Date().toLocaleDateString('es-PE', { year: 'numeric', month: 'long', day: 'numeric' });
        if (modo === 'firma') {
          // Hoja para firmar en recepción (quien no tiene correo): queda como constancia física
          doc.font('Helvetica-Bold').text('Declaro que leí y acepto estos términos y condiciones.', { align: 'center' });
          doc.moveDown(3);
          doc.font('Helvetica');
          const linea = (etiqueta) => { doc.text(`${etiqueta}: ________________________________________________`); doc.moveDown(1.2); };
          linea('Nombre de la socia'); linea('DNI'); linea('Si es menor, nombre y DNI de su madre, padre o tutor'); linea('Firma'); linea('Fecha');
        } else if (modo === 'previo') {
          doc.font('Helvetica-Bold').text('Para aceptarlos, dicta en recepción el código que llegó en este correo.', { align: 'center' });
          doc.font('Helvetica').text(`Enviado el ${fecha}`, { align: 'center' });
        } else {
          doc.font('Helvetica-Bold').text('Documento Aceptado Electrónicamente', { align: 'center' });
          doc.font('Helvetica').text(`Socia: ${nombreCliente}`, { align: 'center' });
          doc.text(`Fecha de aceptación: ${fecha}`, { align: 'center' });
        }

        doc.end();
      } catch (error) {
        reject(error);
      }
    });
  }

  // Cartel para el mostrador: QR a la página de términos de la web (se lee en el propio celular)
  async generarCartelTerminos(url) {
    const qr = await require('qrcode').toBuffer(url, { width: 600, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#333335' } });
    return new Promise((resolve, reject) => {
      try {
        const doc = new PDFDocument({ size: 'A5', margin: 40 });
        const buffers = [];
        doc.on('data', buffers.push.bind(buffers));
        doc.on('end', () => resolve(Buffer.concat(buffers)));
        doc.fontSize(26).font('Helvetica-Bold').fillColor('#333335').text('GIRL FIT', { align: 'center' });
        doc.moveDown(0.5);
        doc.fontSize(16).text('Antes de inscribirte, lee nuestros', { align: 'center' });
        doc.fillColor('#d6578f').text('Términos y condiciones', { align: 'center' });
        doc.moveDown(0.8);
        const lado = 230;
        doc.image(qr, (doc.page.width - lado) / 2, doc.y, { width: lado });
        doc.y += lado + 15;
        doc.fillColor('#333335').fontSize(12).font('Helvetica').text('Escanea el código con la cámara de tu celular.', { align: 'center' });
        doc.moveDown(0.4);
        doc.fontSize(9).fillColor('#666666').text(url, { align: 'center' });
        doc.moveDown(1);
        doc.fontSize(10).fillColor('#333335').text('También te enviamos una copia a tu correo con un código para aceptarlos. Si es para una menor de edad, los acepta su madre, padre o tutor.', { align: 'center' });
        doc.end();
      } catch (error) { reject(error); }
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
