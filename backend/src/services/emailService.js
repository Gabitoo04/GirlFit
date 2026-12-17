const { marca } = require('../utils/marca');
const nodemailer = require('nodemailer');
require('dotenv').config({ quiet: true, path: require('path').join(__dirname, '../../.env') });

const path = require('path');

// Logo en los correos: va incrustado (cid), no como enlace externo, así Gmail lo muestra sin "mostrar imágenes".
// Se reduce una sola vez a 280 px de ancho (~20 KB) desde el logo de la página web.
const LOGO_CID = 'logo-girlfit';
// El logo activo (Gestión de Tienda → Logos), recortado; si aún no existe, el original de la web
const LOGO_WEB = path.join(process.env.LOGOS_IMG_DIR || path.join(__dirname, '../../../frontend/compartido/img'), 'logo-web.png');
const LOGO_ARCHIVO = require('fs').existsSync(LOGO_WEB) ? LOGO_WEB : path.join(__dirname, '../../../frontend/web/assets/logo-recortado.png');
let logoCache = null;

const { escaparHtml } = require('../utils/html');

// Franja blanca con el logo (el rosa del logo se perdería sobre el fondo rosado) y el título en rosado
const encabezado = (titulo) =>
  '<div style="background-color: #ffffff; padding: 18px 20px 12px; text-align: center;"><img src="cid:' + LOGO_CID + '" alt="' + marca() + '" width="140" style="display: inline-block; width: 140px; max-width: 60%; height: auto; border: 0;"></div>' +
  '<div style="background-color: #f192b9; padding: 16px 20px; text-align: center;"><h1 style="color: #fff; margin: 0; font-size: 22px;">' + titulo + '</h1></div>';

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

  // apoderado: nombre del padre, madre o tutor cuando el correo va a él (menor sin correo propio)
  async enviarBienvenida(clienteNombre, clienteCorreo, membresiaTipo, montoPago, pdfTerminos, pdfResponsabilidad, apoderado = null) {
    if (!clienteCorreo || !this.correoConfigurado() || process.env.GMAIL_USER === 'tu_correo@gmail.com') {
      console.log('Envio de correo omitido');
      return false;
    }

    const htmlContent = '<div style="font-family: Arial, sans-serif; color: #333; max-width: 600px; margin: 0 auto; border: 1px solid #ddd; border-radius: 10px; overflow: hidden;">' +
      encabezado('¡Bienvenida a ' + marca() + '! 💪🏻') +
      '<div style="padding: 20px;">' +
        (apoderado
          ? '<h2 style="color: #333335;">Hola, ' + escaparHtml(apoderado) + '</h2>' +
            '<p>Te confirmamos la inscripción de <strong>' + escaparHtml(clienteNombre) + '</strong>. Con tu DNI y este correo puedes ver su membresía, rutina y asistencias en <strong>Mi cuenta</strong> de nuestra página web.</p>'
          : '<h2 style="color: #333335;">Hola, ' + escaparHtml(clienteNombre) + '</h2>' +
            '<p>¡Qué emoción tenerte con nosotras! Te confirmamos que tu inscripción ha sido un éxito.</p>') +
        '<div style="background-color: #ebe5d9; padding: 15px; border-radius: 8px; margin: 20px 0;">' +
          '<h3 style="margin-top: 0; color: #333335;">Detalles de tu membresía:</h3>' +
          '<ul style="list-style-type: none; padding-left: 0;">' +
            '<li style="margin-bottom: 10px;"><strong>🏆 Membresía:</strong> ' + escaparHtml(membresiaTipo) + '</li>' +
            '<li style="margin-bottom: 10px;"><strong>💰 Monto abonado:</strong> S/. ' + montoPago.toFixed(2) + '</li>' +
          '</ul>' +
        '</div>' +
        '<p>Adjunto a este correo encontrarás tus <strong>Términos y Condiciones</strong> y tu <strong>Declaración de Responsabilidad</strong>, los cuales han sido firmados electrónicamente mediante tu registro biométrico en el local.</p>' +
        '<p>Ya puedes acercarte a nuestras instalaciones para empezar tu rutina.</p>' +
        '<p style="margin-top: 30px;">Con cariño,<br><strong>El equipo de ' + marca() + '</strong></p>' +
      '</div>' +
      '<div style="background-color: #333335; color: #fff; text-align: center; padding: 10px; font-size: 12px;">' +
        '© ' + new Date().getFullYear() + ' ' + marca() + ' - Todos los derechos reservados.' +
      '</div>' +
    '</div>';

    const mailOptions = {
      from: '"' + marca() + ' Gym" <' + process.env.GMAIL_USER + '>',
      to: clienteCorreo,
      subject: "¡Bienvenida a " + marca() + "! Confirmación y Documentos 🎉",
      html: htmlContent,
      attachments: []
    };

    if (pdfTerminos) {
      mailOptions.attachments.push({
        filename: `Terminos_y_Condiciones_${require('../utils/marca').marcaArchivo()}.pdf`,
        content: pdfTerminos,
        contentType: 'application/pdf'
      });
    }

    if (pdfResponsabilidad) {
      mailOptions.attachments.push({
        filename: `Declaracion_Responsabilidad_${require('../utils/marca').marcaArchivo()}.pdf`,
        content: pdfResponsabilidad,
        contentType: 'application/pdf'
      });
    }

    return this.enviar(mailOptions);
  }

  // Recordatorio de vencimiento (lo usa avisosService). Devuelve true si se envió.
  async enviarAvisoVencimiento({ nombre, correo, tipo, vence, diasRestantes }) {
    if (!correo || !process.env.GMAIL_USER) return false;
    const esc = escaparHtml;
    const fecha = vence.split('-').reverse().join('/');
    const cuando = diasRestantes <= 0 ? 'hoy' : diasRestantes === 1 ? 'mañana' : `en ${diasRestantes} días`;
    const html = '<div style="font-family: Arial, sans-serif; color: #333; max-width: 600px; margin: 0 auto; border: 1px solid #ddd; border-radius: 10px; overflow: hidden;">' +
      encabezado('Tu membresía vence ' + cuando) +
      '<div style="padding: 20px;">' +
        '<h2 style="color: #333335;">Hola, ' + esc(nombre) + '</h2>' +
        '<p>Te recordamos que tu <strong>' + esc(tipo) + '</strong> vence el <strong>' + esc(fecha) + '</strong>.</p>' +
        '<p>Renueva en recepción para seguir entrenando sin interrupciones. ¡Te esperamos! 💪🏻</p>' +
        '<p style="margin-top: 30px;">Con cariño,<br><strong>El equipo de ' + marca() + '</strong></p>' +
      '</div>' +
      '<div style="background-color: #333335; color: #fff; text-align: center; padding: 10px; font-size: 12px;">© ' + new Date().getFullYear() + ' ' + marca() + '</div>' +
    '</div>';
    return this.enviar({ to: correo, subject: `Tu membresía ${marca()} vence ${cuando} (${fecha})`, html });
  }

  // ---------- Envío común ----------
  // CORREO_SIMULADO=1 (pruebas automáticas): no envía nada, guarda el correo en this.enviados.
  correoConfigurado() { return !!process.env.GMAIL_USER || process.env.CORREO_SIMULADO === '1'; }

  async enviar({ to, subject, html, attachments }) {
    if (!to) return false;
    // Gimnasio mixto (Datos del gimnasio → Público): el texto escrito en femenino pasa a su forma general
    const { adaptar } = require('../utils/marca');
    subject = adaptar(subject); html = adaptar(html);
    if (process.env.CORREO_SIMULADO === '1') {
      this.enviados = this.enviados || [];
      this.enviados.push({ to, subject, html, attachments });
      return true;
    }
    if (!process.env.GMAIL_USER) { console.log(`[correo] omitido (sin GMAIL_USER): ${subject} -> ${to}`); return false; }
    try {
      const adjuntos = [...(attachments || [])];
      if (html && html.includes('cid:' + LOGO_CID)) {
        const logo = await this.logo();
        if (logo) adjuntos.push({ filename: 'logo-girlfit.png', content: logo, cid: LOGO_CID, contentType: 'image/png' });
      }
      await this.transporter.sendMail({ from: '"' + marca() + ' Gym" <' + process.env.GMAIL_USER + '>', to, subject, html, attachments: adjuntos });
      return true;
    } catch (error) {
      console.error(`[correo] error enviando "${subject}" a ${to}:`, error.message);
      return false;
    }
  }

  // Al activar otro logo, los siguientes correos lo usan
  reiniciarLogo() { logoCache = null; }

  async logo() {
    if (!logoCache) {
      logoCache = require('sharp')(require('fs').existsSync(LOGO_WEB) ? LOGO_WEB : LOGO_ARCHIVO).resize({ width: 280 }).png({ compressionLevel: 9, palette: true }).toBuffer()
        .catch(e => { console.error('[correo] no se pudo preparar el logo:', e.message); logoCache = null; return null; });
    }
    return logoCache;
  }

  plantilla(titulo, cuerpo) {
    return '<div style="font-family: Arial, sans-serif; color: #333; max-width: 600px; margin: 0 auto; border: 1px solid #ddd; border-radius: 10px; overflow: hidden;">' +
      encabezado(escaparHtml(titulo)) +
      '<div style="padding: 20px;">' + cuerpo + '<p style="margin-top: 30px;">Con cariño,<br><strong>El equipo de ' + marca() + '</strong></p></div>' +
      '<div style="background-color: #333335; color: #fff; text-align: center; padding: 10px; font-size: 12px;">© ' + new Date().getFullYear() + ' ' + marca() + '</div>' +
    '</div>';
  }

  detalle(filas) {
    return '<div style="background-color: #ebe5d9; padding: 15px; border-radius: 8px; margin: 20px 0;"><table style="width:100%; border-collapse: collapse;">' +
      filas.filter(f => f && f[1] !== undefined && f[1] !== null && f[1] !== '').map(([k, v]) => '<tr><td style="padding: 4px 0; color: #666;">' + escaparHtml(k) + '</td><td style="padding: 4px 0; text-align: right;"><strong>' + escaparHtml(v) + '</strong></td></tr>').join('') +
      '</table></div>';
  }

  // Código de verificación de correo (6 dígitos)
  async enviarCodigoVerificacion(correo, codigo) {
    return this.enviar({
      to: correo,
      subject: `Tu código de verificación ${marca()}: ${codigo}`,
      html: this.plantilla('Verifica tu correo',
        '<p>Usa este código para confirmar tu correo en ' + marca() + ':</p>' +
        '<p style="font-size: 32px; letter-spacing: 8px; font-weight: bold; text-align: center; color: #333335;">' + escaparHtml(codigo) + '</p>' +
        '<p style="color: #666; font-size: 13px;">Vence en 15 minutos. Si no lo pediste, ignora este correo.</p>')
    });
  }

  // Recuperación de contraseña del personal
  async enviarCodigoRecuperacion(correo, codigo) {
    return this.enviar({
      to: correo,
      subject: marca() + ' - Código de recuperación',
      html: this.plantilla('Recuperación de contraseña',
        '<p>Solicitaste restablecer tu contraseña. Usa este código (válido por 15 minutos):</p>' +
        '<p style="font-size: 32px; letter-spacing: 8px; font-weight: bold; text-align: center; color: #333335;">' + escaparHtml(codigo) + '</p>' +
        '<p style="color: #666; font-size: 13px;">Si no fuiste tú, ignora este correo: tu contraseña no cambiará.</p>')
    });
  }

  // Aviso al personal cuando su cuenta se bloquea por intentos fallidos
  async enviarAlertaBloqueo(correo, nombre) {
    const url = (process.env.APP_URL || 'http://localhost:' + (process.env.PORT || 3000)) + '/recuperar';
    return this.enviar({
      to: correo,
      subject: 'Alerta de seguridad: cuenta bloqueada temporalmente',
      html: this.plantilla('Cuenta bloqueada 15 minutos',
        '<p>Hola <strong>' + escaparHtml(nombre) + '</strong>,</p>' +
        '<p>Tu cuenta se bloqueó temporalmente por varios intentos fallidos de inicio de sesión.</p>' +
        '<p>Si olvidaste tu contraseña, puedes restablecerla aquí: <a href="' + escaparHtml(url) + '">Recuperar contraseña</a>.</p>' +
        '<p style="color: #666; font-size: 13px;">Si no fuiste tú, cambia tu contraseña o avisa a la administración.</p>')
    });
  }

  // Una clienta que volvió por la web cambió su correo: aviso al correo anterior por si no fue ella
  async enviarAvisoCambioCorreo(correoAnterior, nombre, correoNuevoOculto) {
    return this.enviar({
      to: correoAnterior,
      subject: 'Tu cuenta de ' + marca() + ' ahora usa otro correo',
      html: this.plantilla('Cambiamos el correo de tu cuenta',
        '<p>Hola <strong>' + escaparHtml(nombre) + '</strong>,</p>' +
        '<p>Volviste a inscribirte en ' + marca() + ' desde la página web y tu cuenta ahora usa el correo <strong>' + escaparHtml(correoNuevoOculto) + '</strong>.</p>' +
        '<p style="color: #666; font-size: 13px;">Si no fuiste tú, acércate a recepción con tu DNI o responde este correo.</p>')
    });
  }

  // Comprobante de un pago en línea (renovación o pedido de tienda)
  async enviarComprobante({ correo, nombre, titulo, intro, filas, nota }) {
    return this.enviar({
      to: correo,
      subject: `${titulo} · ${marca()}`,
      html: this.plantilla(titulo,
        '<h2 style="color: #333335;">Hola, ' + escaparHtml(nombre) + '</h2><p>' + escaparHtml(intro) + '</p>' +
        this.detalle(filas) + (nota ? '<p>' + escaparHtml(nota) + '</p>' : ''))
    });
  }
}

module.exports = new EmailService();

