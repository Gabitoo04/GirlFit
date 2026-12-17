const { marca } = require('../utils/marca');
const PDFDocument = require('pdfkit');
const legal = require('./legalService');

// Arma un PDF en memoria: "dibujar" escribe el contenido y se devuelve el Buffer
function crearPdf(opciones, dibujar) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument(opciones);
      // Gimnasio mixto: todo texto del PDF pasa sin trato en femenino (utils/marca.js)
      const escribir = doc.text.bind(doc);
      doc.text = (texto, ...resto) => escribir(typeof texto === 'string' ? require('../utils/marca').adaptar(texto) : texto, ...resto);
      const buffers = [];
      doc.on('data', buffers.push.bind(buffers));
      doc.on('end', () => resolve(Buffer.concat(buffers)));
      dibujar(doc);
      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

// Encabezado común de los documentos de la clienta
function encabezado(doc, titulo) {
  doc.fontSize(22).font('Helvetica-Bold').text(marca(), { align: 'center' });
  if (require('../utils/marca').soloMujeres()) doc.fontSize(10).font('Helvetica').text('Exclusivo para mujeres', { align: 'center' }); // gimnasio mixto: sin subtítulo
  doc.moveDown(2);
  doc.fontSize(14).font('Helvetica-Bold').text(titulo, { align: 'center' });
}

// Logo activo reducido a 240 px para el váucher (el original pesa ~1.6 MB). Se recalcula si cambia el logo.
let logoCache = { clave: null, buffer: null };
async function logoChico() {
  try {
    const fs = require('fs');
    const archivo = require('./configWebService').archivoLogo('logo.png');
    const clave = `${archivo}:${fs.statSync(archivo).mtimeMs}`;
    if (logoCache.clave !== clave) {
      logoCache = { clave, buffer: await require('sharp')(archivo).resize({ width: 240, withoutEnlargement: true }).png().toBuffer() };
    }
    return logoCache.buffer;
  } catch (e) { return null; } // sin logo, el váucher igual se genera
}

class PdfService {
  // Términos y condiciones (Buffer)
  // modo: 'aceptado' (copia tras inscribirse), 'previo' (para leer antes de aceptar, va con el código)
  //       o 'firma' (hoja impresa con líneas para la firma de la clienta o su apoderado)
  async generarTerminosYCondiciones(nombreCliente, { modo = 'aceptado' } = {}) {
    return crearPdf({ margin: 50 }, (doc) => {
      encabezado(doc, 'TÉRMINOS Y CONDICIONES DEL SERVICIO');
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
    });
  }

  // Váucher de un pago (Mi cuenta en la web y en la app). p: datos de miCuentaService.datosVoucher.
  // Es la nota de venta del gimnasio; si el pago tiene boleta electrónica aceptada, se indica su número.
  async generarVoucher(p) {
    const empresa = legal.empresa();
    const ROSA = '#d6578f', GRIS = '#666666', TEXTO = '#333335';
    const soles = (n) => 'S/ ' + Number(n || 0).toFixed(2);
    const logo = await logoChico();

    return crearPdf({ size: 'A5', margin: 36, info: { Title: `Váucher ${p.comprobante} - ${marca()}` } }, (doc) => {
      const ancho = doc.page.width - 72;
      if (logo) {
        try { doc.image(logo, (doc.page.width - 70) / 2, doc.y, { fit: [70, 70] }); doc.y += 76; } catch (e) { /* formato de logo no admitido */ }
      }
      doc.fillColor(TEXTO).fontSize(16).font('Helvetica-Bold').text(marca(), { align: 'center' });
      doc.fontSize(8).font('Helvetica').fillColor(GRIS)
        .text(`${empresa.razon_social} · RUC ${empresa.ruc}`, { align: 'center' })
        .text(empresa.direccion, { align: 'center' });
      doc.moveDown(0.8);
      doc.fillColor(ROSA).fontSize(13).font('Helvetica-Bold').text('VÁUCHER DE PAGO', { align: 'center' });
      doc.fillColor(TEXTO).fontSize(10).font('Helvetica').text(`Nota de venta N° ${p.comprobante}`, { align: 'center' });
      if (p.boleta) doc.fontSize(8).fillColor(GRIS).text(`Boleta electrónica ${p.boleta}`, { align: 'center' });
      doc.moveDown(0.6);

      const linea = () => { doc.moveTo(36, doc.y).lineTo(36 + ancho, doc.y).dash(2, { space: 2 }).strokeColor('#cccccc').stroke().undash(); doc.moveDown(0.5); };
      const fila = (etiqueta, valor) => {
        if (valor === null || valor === undefined || valor === '') return;
        const y = doc.y;
        doc.fontSize(9).font('Helvetica-Bold').fillColor(GRIS).text(etiqueta, 36, y, { width: ancho * 0.4 });
        const alto1 = doc.y - y;
        doc.font('Helvetica').fillColor(TEXTO).text(String(valor), 36 + ancho * 0.4, y, { width: ancho * 0.6, align: 'right' });
        doc.y = Math.max(doc.y, y + alto1) + 3;
      };

      linea();
      fila('Fecha y hora', p.fecha);
      fila('Clienta', p.cliente);
      fila('Documento', p.documento);
      linea();
      fila('Concepto', p.concepto);
      if (p.membresia) {
        fila('Membresía', p.membresia.tipo);
        fila('Vigencia', `Del ${p.membresia.inicio} al ${p.membresia.vence}`);
      }
      for (const d of p.productos || []) fila(`${d.cantidad} × ${d.nombre}`, soles(d.subtotal));
      if (p.descuento_combo > 0) fila('Descuento por combo', `−${soles(p.descuento_combo)}`);
      if (p.envio > 0) fila('Envío', soles(p.envio));
      fila('Medio de pago', p.canal === 'En línea' ? `${p.metodo_pago} (en línea)` : p.metodo_pago);
      fila('Referencia', p.referencia);
      linea();

      const y = doc.y;
      doc.fontSize(13).font('Helvetica-Bold').fillColor(TEXTO).text('TOTAL', 36, y);
      doc.fillColor(ROSA).text(soles(p.monto), 36, y, { width: ancho, align: 'right' });
      doc.moveDown(0.8);

      if (p.estado === 'Cancelado') {
        doc.fontSize(11).font('Helvetica-Bold').fillColor('#c0392b')
          .text(`PAGO ANULADO${p.anulado_en ? ' EL ' + p.anulado_en : ''}`, 36, doc.y, { width: ancho, align: 'center' });
        doc.moveDown(0.5);
      }
      doc.fontSize(8).font('Helvetica').fillColor(GRIS)
        .text('¡Gracias por entrenar con nosotras!', 36, doc.y, { width: ancho, align: 'center' })
        .text(`Descargado desde Mi cuenta el ${new Date().toLocaleString('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' })}`, { width: ancho, align: 'center' })
        .text(`Consultas: ${empresa.correo} · ${empresa.telefono}`, { width: ancho, align: 'center' });
    });
  }

  // Cartel para el mostrador: QR a la página de términos de la web (se lee en el propio celular)
  async generarCartelTerminos(url) {
    const qr = await require('qrcode').toBuffer(url, { width: 600, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#333335' } });
    return crearPdf({ size: 'A5', margin: 40 }, (doc) => {
      doc.fontSize(26).font('Helvetica-Bold').fillColor('#333335').text(marca(), { align: 'center' });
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
    });
  }

  // Declaración de salud y riesgos del ejercicio (Buffer)
  // consentido: resultado de consentimientoService.validarDatos (null si no registró biometría)
  async generarDeclaracionResponsabilidad(nombreCliente, documento, consentido = null) {
    return crearPdf({ margin: 50 }, (doc) => {
      encabezado(doc, 'DECLARACIÓN DE SALUD Y RIESGOS DEL EJERCICIO');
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

      // Línea de firma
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
    });
  }
}

module.exports = new PdfService();
