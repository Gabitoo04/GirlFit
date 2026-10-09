const nodemailer = require('nodemailer');
require('dotenv').config({ path: require('path').join(__dirname, '../../.env') });

const escaparHtml = (t) => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

class EmailService {
  constructor() {
    this.transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: process.env.SMTP_PORT || 465,
      secure: true, 
      auth: {
        user: process.env.GMAIL_USER,
        pass: process.env.GMAIL_APP_PASSWORD,
      },
    });
  }

  async enviarBienvenida(clienteNombre, clienteCorreo, membresiaTipo, montoPago, pdfTerminos, pdfResponsabilidad) {
    if (!clienteCorreo || !process.env.GMAIL_USER || process.env.GMAIL_USER === 'tu_correo@gmail.com') {
      console.log('Envio de correo omitido');
      return false;
    }

    const htmlContent = '<div style="font-family: Arial, sans-serif; color: #333; max-width: 600px; margin: 0 auto; border: 1px solid #ddd; border-radius: 10px; overflow: hidden;">' +
      '<div style="background-color: #f192b9; padding: 20px; text-align: center;">' +
        '<h1 style="color: #fff; margin: 0;">¡Bienvenida a GIRL FIT! 💪🏻</h1>' +
      '</div>' +
      '<div style="padding: 20px;">' +
        '<h2 style="color: #333335;">Hola, ' + escaparHtml(clienteNombre) + '</h2>' +
        '<p>¡Qué emoción tenerte con nosotras! Te confirmamos que tu inscripción ha sido un éxito.</p>' +
        '<div style="background-color: #ebe5d9; padding: 15px; border-radius: 8px; margin: 20px 0;">' +
          '<h3 style="margin-top: 0; color: #333335;">Detalles de tu Plan:</h3>' +
          '<ul style="list-style-type: none; padding-left: 0;">' +
            '<li style="margin-bottom: 10px;"><strong>🏆 Membresía:</strong> ' + escaparHtml(membresiaTipo) + '</li>' +
            '<li style="margin-bottom: 10px;"><strong>💰 Monto abonado:</strong> S/. ' + montoPago.toFixed(2) + '</li>' +
          '</ul>' +
        '</div>' +
        '<p>Adjunto a este correo encontrarás tus <strong>Términos y Condiciones</strong> y tu <strong>Declaración de Responsabilidad</strong>, los cuales han sido firmados electrónicamente mediante tu registro biométrico en el local.</p>' +
        '<p>Ya puedes acercarte a nuestras instalaciones para empezar tu rutina.</p>' +
        '<p style="margin-top: 30px;">Con cariño,<br><strong>El equipo de GIRL FIT</strong></p>' +
      '</div>' +
      '<div style="background-color: #333335; color: #fff; text-align: center; padding: 10px; font-size: 12px;">' +
        '© ' + new Date().getFullYear() + ' GIRL FIT - Todos los derechos reservados.' +
      '</div>' +
    '</div>';

    const mailOptions = {
      from: '"GIRL FIT Gym" <' + process.env.GMAIL_USER + '>',
      to: clienteCorreo,
      subject: "¡Bienvenida a GIRL FIT! Confirmación y Documentos 🎉",
      html: htmlContent,
      attachments: []
    };

    if (pdfTerminos) {
      mailOptions.attachments.push({
        filename: 'Terminos_y_Condiciones_GIRLFIT.pdf',
        content: pdfTerminos,
        contentType: 'application/pdf'
      });
    }

    if (pdfResponsabilidad) {
      mailOptions.attachments.push({
        filename: 'Declaracion_Responsabilidad_GIRLFIT.pdf',
        content: pdfResponsabilidad,
        contentType: 'application/pdf'
      });
    }

    try {
      const info = await this.transporter.sendMail(mailOptions);
      console.log("Correo enviado: %s", info.messageId);
      return true;
    } catch (error) {
      console.error("Error al enviar el correo:", error);
      return false;
    }
  }

  // Recordatorio de vencimiento (lo usa avisosService). Devuelve true si se envió.
  async enviarAvisoVencimiento({ nombre, correo, tipo, vence, diasRestantes }) {
    if (!correo || !process.env.GMAIL_USER) return false;
    const esc = (t) => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const fecha = vence.split('-').reverse().join('/');
    const cuando = diasRestantes <= 0 ? 'hoy' : diasRestantes === 1 ? 'mañana' : `en ${diasRestantes} días`;
    const html = '<div style="font-family: Arial, sans-serif; color: #333; max-width: 600px; margin: 0 auto; border: 1px solid #ddd; border-radius: 10px; overflow: hidden;">' +
      '<div style="background-color: #f192b9; padding: 20px; text-align: center;"><h1 style="color: #fff; margin: 0;">Tu membresía vence ' + cuando + '</h1></div>' +
      '<div style="padding: 20px;">' +
        '<h2 style="color: #333335;">Hola, ' + esc(nombre) + '</h2>' +
        '<p>Te recordamos que tu <strong>' + esc(tipo) + '</strong> vence el <strong>' + esc(fecha) + '</strong>.</p>' +
        '<p>Renueva en recepción para seguir entrenando sin interrupciones. ¡Te esperamos! 💪🏻</p>' +
        '<p style="margin-top: 30px;">Con cariño,<br><strong>El equipo de GIRL FIT</strong></p>' +
      '</div>' +
      '<div style="background-color: #333335; color: #fff; text-align: center; padding: 10px; font-size: 12px;">© ' + new Date().getFullYear() + ' GIRL FIT</div>' +
    '</div>';
    try {
      await this.transporter.sendMail({
        from: '"GIRL FIT Gym" <' + process.env.GMAIL_USER + '>',
        to: correo,
        subject: `Tu membresía GIRL FIT vence ${cuando} (${fecha})`,
        html
      });
      return true;
    } catch (error) {
      console.error('Error enviando aviso de vencimiento:', error.message);
      return false;
    }
  }
}

module.exports = new EmailService();

