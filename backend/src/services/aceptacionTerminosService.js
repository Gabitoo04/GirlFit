// =============================================
// GIRL FIT - Aceptación de los términos en recepción
// =============================================
// La clienta (o el apoderado de un menor) debe poder LEER los términos antes de aceptarlos, sin depender de
// la pantalla de recepción. Dos formas, y queda registrada cuál se usó (clientes.terminos_medio):
//   1) Código al correo (recomendada): le llegan los términos en PDF y un código de 6 dígitos; lo dicta en
//      recepción y recién entonces se guarda la inscripción. Prueba que los recibió y aceptó ella misma.
//   2) Hoja impresa firmada: para quien no tiene correo. Recepción imprime los términos y guarda la hoja.
// Además, un cartel con QR a la página de términos para el mostrador.
const { marca } = require('../utils/marca');
const { AppError } = require('../utils/errores');
const verificacion = require('./verificacionCorreoService');
const emailService = require('./emailService');
const pdfService = require('./pdfService');
const { escaparHtml } = require('../utils/html');

// Dirección pública de la página de términos (WEB_URL_PUBLICA en el .env; si no, la del servidor)
function enlaceTerminos(req) {
  const base = (process.env.WEB_URL_PUBLICA || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
  const url = `${base}/paginaweb/pages/terminos.html`;
  return { url, local: /\/\/(localhost|127\.|\[::1\])/i.test(url) };
}

// Envía los términos (PDF para leer antes de aceptar) con el código de aceptación
async function enviarCodigo({ correo, nombre }, ip) {
  const nombreLimpio = String(nombre || '').trim().slice(0, 150);
  const r = await verificacion.solicitar(correo, ip, {
    enviar: async (destino, codigo) => emailService.enviar({
      to: destino,
      subject: `Términos y condiciones de ${marca()}: tu código ${codigo}`,
      html: emailService.plantilla('Términos y condiciones',
        `<p>Hola${nombreLimpio ? ' ' + escaparHtml(nombreLimpio.split(' ')[0]) : ''},</p>` +
        '<p>Antes de completar la inscripción, lee los <strong>términos y condiciones</strong> adjuntos (también están en nuestra página web). Si estás de acuerdo, dicta este código en recepción:</p>' +
        '<p style="font-size: 32px; letter-spacing: 8px; font-weight: bold; text-align: center; color: #333335;">' + escaparHtml(codigo) + '</p>' +
        '<p style="font-size: 12px; color: #777;">El código vence en 15 minutos. Si la inscripción es de un menor de edad, al dictarlo aceptas como su madre, padre o tutor. Si no pediste esto, ignora el correo.</p>'),
      attachments: [{ filename: `Terminos_y_Condiciones_${require('../utils/marca').marcaArchivo()}.pdf`, content: await pdfService.generarTerminosYCondiciones(nombreLimpio, { modo: 'previo' }), contentType: 'application/pdf' }]
    })
  });
  return { correo: r.correo, vence_minutos: r.vence_minutos };
}

// Al guardar la inscripción en recepción: valida cómo aceptó y devuelve el texto para clientes.terminos_medio.
// El código solo vale si llegó al correo de la clienta o al de su apoderado.
async function exigir(data) {
  const codigo = String(data.codigo_terminos || '').trim();
  if (codigo) {
    const correo = String(data.correo_terminos || '').trim().toLowerCase();
    const permitidos = [data.correo, data.apoderado_correo].filter(Boolean).map(c => String(c).toLowerCase());
    if (!permitidos.includes(correo)) throw new AppError('El código debe enviarse al correo de la clienta o al de su apoderado.');
    await verificacion.verificar(correo, codigo);
    return { medio: `Código al correo (${correo})`, correo };
  }
  if (data.acepta_terminos === true || data.acepta_terminos === 'true') return { medio: 'Hoja firmada en recepción', correo: null };
  throw new AppError('Falta la aceptación de los términos: envía el código al correo o marca que firmó la hoja impresa.');
}

module.exports = { enlaceTerminos, enviarCodigo, exigir };
