// =============================================
// GIRL FIT - Alerta de permanencia (una asistencia por visita)
// =============================================
// El límite es 3 horas (igual que la salida automática). Si la cámara vuelve a ver a una clienta que sigue dentro
// pasado ese tiempo, NO se crea otra asistencia: queda "Fuera de horario", se le envía UN correo con la foto de
// ese momento ("descansa un rato, vuelve mañana") y recepción ve un aviso en la campana. Si es menor y su apoderado
// autorizó los avisos de ingreso, a él también le llega la foto ("sigue fuera de horario"), como en un colegio. asistencias.alerta_permanencia_en
// evita repetirlo en la misma visita. La foto no se guarda: solo viaja en ese correo (igual que el aviso al apoderado).
const { marca } = require('../utils/marca');
const { pool } = require('../config/db');
const emailService = require('./emailService');
const { escaparHtml } = require('../utils/html');

const LIMITE_MINUTOS = Number(process.env.PERMANENCIA_MINUTOS) || 180;

// 150 -> "2 horas y media", 180 -> "3 horas", 200 -> "3 h 20 min"
function textoLimite(min = LIMITE_MINUTOS) {
  const h = Math.floor(min / 60), m = min % 60;
  if (m === 0) return `${h} hora${h === 1 ? '' : 's'}`;
  if (m === 30) return `${h} hora${h === 1 ? '' : 's'} y media`;
  return `${h} h ${m} min`;
}

// Se llama cuando la cámara vuelve a reconocer a una clienta que ya ingresó hoy (una asistencia por día). Si la ve,
// sigue en el gimnasio aunque ya tenga su salida automática de las 3 horas: también se le avisa.
// Devuelve true si envió la alerta.
// Nunca lanza error: no debe frenar la cámara.
async function revisar(asistenciaId, clienteId, { foto = null } = {}) {
  try {
    // Marca primero (solo si pasó el límite y aún no se avisó): dos cámaras a la vez no envían dos correos
    const [r] = await pool.query(
      `UPDATE asistencias SET alerta_permanencia_en = NOW()
       WHERE id = ? AND alerta_permanencia_en IS NULL
         AND fecha_hora <= NOW() - INTERVAL ? MINUTE`, [asistenciaId, LIMITE_MINUTOS]);
    if (!r.affectedRows) return false;

    const [[c]] = await pool.query(
      `SELECT c.nombre, c.nombres, c.apellidos, c.correo, c.apoderado_correo, c.apoderado_nombre, c.aviso_ingreso_apoderado,
              DATE_FORMAT(a.fecha_hora, '%H:%i') AS hora, DATE_FORMAT(NOW(), '%H:%i') AS ahora
       FROM asistencias a JOIN clientes c ON c.id = a.cliente_id WHERE a.id = ? AND c.id = ?`, [asistenciaId, clienteId]);
    if (!c) return false;
    const destino = c.correo || c.apoderado_correo; // una menor sin correo propio: le llega a su apoderado
    const { recortarRostro } = require('./apoderadoService');
    const imagen = destino && foto && foto.jpeg ? await recortarRostro(foto.jpeg, foto.caja).catch(() => null) : null;
    let enviado = false;
    if (destino) {
      const nombre = escaparHtml((c.nombres || c.nombre || '').trim().split(/\s+/)[0] || '');
      enviado = await emailService.enviar({
        to: destino,
        subject: 'Descansa un rato, vuelve mañana 💪',
        html: emailService.plantilla('¡Buen entrenamiento!',
          `<p>Hola${nombre ? ' ' + nombre : ''},</p>` +
          `<p><strong>Tienes más de ${textoLimite()} entrenando.</strong> Tu cuerpo también necesita recuperarse: descansa un rato y vuelve mañana.</p>` +
          emailService.detalle([['Ingreso de hoy', c.hora]]) +
          (imagen ? '<p style="text-align:center;"><img src="cid:foto-permanencia" alt="Foto de la cámara" width="240" style="width:240px; max-width:80%; border-radius:12px;"></p>' +
            '<p style="font-size:12px; color:#777; text-align:center;">Foto tomada por la cámara del gimnasio. ' + marca() + ' no la guarda: solo se envía en este correo.</p>' : '')),
        attachments: imagen ? [{ filename: 'gimnasio.jpg', content: imagen, cid: 'foto-permanencia', contentType: 'image/jpeg' }] : []
      });
    }
    // Apoderado que autorizó los avisos: también recibe la foto (si no se la enviamos ya arriba)
    if (c.aviso_ingreso_apoderado && c.apoderado_correo && c.apoderado_correo !== destino) {
      await emailService.enviar({
        to: c.apoderado_correo,
        subject: `${(c.nombres || c.nombre || '').trim().split(/\s+/)[0]} sigue en ${marca()} fuera de horario`,
        html: emailService.plantilla('Aviso fuera de horario',
          `<p>Hola${c.apoderado_nombre ? ' ' + escaparHtml(c.apoderado_nombre.split(' ')[0]) : ''},</p>` +
          `<p><strong>${escaparHtml(c.nombre)}</strong> sigue en el gimnasio fuera de horario: lleva más de ${textoLimite()} entrenando. Le pedimos que descanse y vuelva mañana.</p>` +
          emailService.detalle([['Ingreso de hoy', c.hora], ['Vista por la cámara', c.ahora]]) +
          (imagen ? '<p style="text-align:center;"><img src="cid:foto-permanencia" alt="Foto de la cámara" width="240" style="width:240px; max-width:80%; border-radius:12px;"></p>' +
            '<p style="font-size:12px; color:#777; text-align:center;">Foto tomada por la cámara del gimnasio. ' + marca() + ' no la guarda: solo se envía en este correo.</p>' : '') +
          '<p style="font-size:12px; color:#777;">Recibes este aviso porque autorizaste los avisos de ingreso en la inscripción. Para dejar de recibirlo, avísanos en recepción.</p>'),
        attachments: imagen ? [{ filename: 'gimnasio.jpg', content: imagen, cid: 'foto-permanencia', contentType: 'image/jpeg' }] : []
      });
    }
    require('../sockets/web').avisarWeb(['cuentas']); // Asistencias muestra "Fuera de horario" al instante
    await require('./notificacionesService').permanencia({ asistenciaId, cliente: c, hora: c.hora, limite: textoLimite(), enviado });
    return enviado;
  } catch (e) {
    console.error('[alerta de permanencia]', e.message);
    return false;
  }
}

module.exports = { revisar, textoLimite, LIMITE_MINUTOS };
