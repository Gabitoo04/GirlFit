const PDFDocument = require('pdfkit');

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
        doc.moveDown();

        // Contenido
        doc.fontSize(10).font('Helvetica').text(`Bienvenida ${nombreCliente}, al aceptar tu inscripción, confirmas conocer y aceptar las siguientes normativas:`, { align: 'justify' });
        doc.moveDown();

        doc.font('Helvetica-Bold').text('1. Membresía Intransferible:');
        doc.font('Helvetica').text('El acceso al gimnasio es personal y exclusivo para la titular registrada mediante su validación biométrica (rostro/huella). No está permitido transferir el acceso ni solicitar congelamientos fuera de las políticas establecidas.', { align: 'justify' });
        doc.moveDown();

        doc.font('Helvetica-Bold').text('2. Espacio Exclusivo:');
        doc.font('Helvetica').text('GIRL FIT es un ambiente exclusivo para mujeres. No se permite el acceso a acompañantes masculinos en la zona de entrenamiento bajo ninguna circunstancia, para garantizar la comodidad y privacidad de todas nuestras clientas.', { align: 'justify' });
        doc.moveDown();

        doc.font('Helvetica-Bold').text('3. Pagos y Mensualidades:');
        doc.font('Helvetica').text('Para acceder a las instalaciones, la membresía debe estar pagada y activa. Las renovaciones deben realizarse puntualmente para evitar el bloqueo automático en el sistema de ingreso.', { align: 'justify' });
        doc.moveDown();

        doc.font('Helvetica-Bold').text('4. Normas de Convivencia:');
        doc.font('Helvetica').text('Es de uso obligatorio traer toalla personal para limpiar las máquinas después de su uso. Asimismo, cada clienta está en la obligación de regresar los equipos (pesas, colchonetas, bandas) a su lugar original al terminar su rutina.', { align: 'justify' });
        doc.moveDown();

        doc.font('Helvetica-Bold').text('5. Objetos Personales:');
        doc.font('Helvetica').text('El uso de casilleros es estrictamente temporal y válido solo durante el tiempo de entrenamiento. El gimnasio no se hace responsable por pérdida o robo de artículos de valor dejados en las instalaciones o en los lockers.', { align: 'justify' });
        doc.moveDown(3);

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
        doc.fontSize(14).font('Helvetica-Bold').text('DECLARACIÓN DE RESPONSABILIDAD PERSONAL', { align: 'center' });
        doc.moveDown();

        // Contenido Principal
        doc.fontSize(10).font('Helvetica').text(
          `Mediante la presente, yo, ${nombreCliente}, identificada con DNI ${documento}, declaro voluntariamente que utilizo las instalaciones, máquinas y servicios de GIRL FIT bajo mi propia y exclusiva responsabilidad.`,
          { align: 'justify' }
        );
        doc.moveDown();

        doc.text(
          `Confirmo y garantizo que me encuentro en condiciones de salud óptimas, apta para realizar actividad física, rutinas de fuerza y ejercicio cardiovascular. Declaro no poseer condiciones médicas preexistentes que pudieran agravarse por el esfuerzo físico, o, en caso de poseerlas, cuento con la debida autorización de mi médico tratante.`,
          { align: 'justify' }
        );
        doc.moveDown();

        doc.text(
          `Libero expresa y formalmente a GIRL FIT, su administración y a su personal de entrenadoras de cualquier responsabilidad civil, penal o indemnizatoria por lesiones, accidentes, desgarros o problemas de salud que puedan surgir durante mi entrenamiento dentro de las instalaciones. Entiendo que los resultados de accidentes derivados de un uso negligente de los equipos, sobreesfuerzo, o de condiciones médicas preexistentes no informadas corren por mi cuenta.`,
          { align: 'justify' }
        );
        doc.moveDown();

        doc.text(
          `Me comprometo a seguir las instrucciones de las entrenadoras y a usar los equipos con precaución para garantizar mi integridad física y la de las demás socias en el local.`,
          { align: 'justify' }
        );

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
