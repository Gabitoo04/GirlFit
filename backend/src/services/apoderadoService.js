// =============================================
// GIRL FIT - Apoderados de menores (padre, madre o tutor)
// =============================================
// - Sus datos de contacto se registran en la inscripción o después, desde Clientes.
// - Con su DNI y su correo entra a "Mi cuenta" (miCuentaService) y ve a los menores a su cargo.
// - Si lo autoriza (aviso_ingreso_apoderado), cada ingreso del menor le llega por correo con la hora y,
//   si entró por reconocimiento facial, una foto RECORTADA a su rostro (sin otras personas). La foto no se
//   guarda en el sistema: solo viaja en ese correo. asistencias.aviso_apoderado_en queda como constancia.
const { marca } = require('../utils/marca');
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const consentimiento = require('./consentimientoService');
const emailService = require('./emailService');
const { escaparHtml } = require('../utils/html');

// Datos del apoderado de un menor ya inscrito (mismas reglas que en la inscripción)
async function actualizar(clienteId, datos) {
  const [[c]] = await pool.query(
    "SELECT id, nombre, documento, DATE_FORMAT(fecha_nacimiento, '%Y-%m-%d') AS fecha_nacimiento FROM clientes WHERE id = ? AND estado <> 'Eliminado'", [clienteId]);
  if (!c) throw new AppError('Clienta no encontrada.', 404);
  if (!c.fecha_nacimiento) throw new AppError('Primero registra su fecha de nacimiento.');
  const v = consentimiento.validarEdadYApoderado({ ...datos, fecha_nacimiento: c.fecha_nacimiento }, c.documento);
  if (!v.esMenor) throw new AppError(`${c.nombre} ya es mayor de edad: no necesita apoderado.`);
  const a = v.apoderado;
  await pool.query(
    `UPDATE clientes SET apoderado_nombre = ?, apoderado_documento = ?, apoderado_parentesco = ?, apoderado_correo = ?,
            apoderado_telefono = ?, aviso_ingreso_apoderado = ? WHERE id = ?`,
    [a.nombre, a.documento, a.parentesco, a.correo, a.telefono, a.aviso ? 1 : 0, c.id]);
  return { cliente: c, apoderado: a, edad: v.edad };
}

// Recorta la foto al rostro (con margen) para no enviar a otras personas que salgan en la cámara
async function recortarRostro(jpeg, caja) {
  const sharp = require('sharp');
  const img = sharp(Buffer.from(jpeg));
  const { width, height } = await img.metadata();
  let recorte = null;
  if (Array.isArray(caja) && caja.length === 4) {
    const [x1, y1, x2, y2] = caja;
    const lado = Math.max(x2 - x1, y2 - y1) * 1.8; // cabeza y hombros
    const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2 + (y2 - y1) * 0.15;
    const izq = Math.max(0, Math.round(cx - lado / 2)), arr = Math.max(0, Math.round(cy - lado / 2));
    recorte = { left: izq, top: arr, width: Math.min(width - izq, Math.round(lado)), height: Math.min(height - arr, Math.round(lado)) };
    if (recorte.width < 20 || recorte.height < 20) recorte = null;
  }
  if (!recorte) return null; // sin la ubicación del rostro no se envía el cuadro completo
  return img.extract(recorte).resize({ width: 360, height: 360, fit: 'cover' }).jpeg({ quality: 80 }).toBuffer();
}

const horaLima = (d) => d.toLocaleString('es-PE', { timeZone: 'America/Lima', weekday: 'long', day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });

// Aviso al apoderado tras un ingreso exitoso. Nunca lanza error (no debe frenar la asistencia).
// foto: { jpeg, caja } solo en el ingreso facial.
async function avisarIngreso(asistenciaId, clienteId, { metodo = 'Manual', foto = null } = {}) {
  try {
    const [[c]] = await pool.query(
      `SELECT nombre, apoderado_nombre, apoderado_correo, aviso_ingreso_apoderado FROM clientes WHERE id = ?`, [clienteId]);
    if (!c || !c.aviso_ingreso_apoderado || !c.apoderado_correo) return false;
    const [[a]] = await pool.query('SELECT fecha_hora FROM asistencias WHERE id = ?', [asistenciaId]);
    const momento = a ? new Date(a.fecha_hora) : new Date();
    const imagen = foto && foto.jpeg ? await recortarRostro(foto.jpeg, foto.caja).catch(() => null) : null;
    const hora = horaLima(momento);
    const enviado = await emailService.enviar({
      to: c.apoderado_correo,
      subject: `${c.nombre.split(' ')[0]} ingresó a ${marca()}`,
      html: emailService.plantilla('Aviso de ingreso',
        `<p>Hola${c.apoderado_nombre ? ' ' + escaparHtml(c.apoderado_nombre.split(' ')[0]) : ''},</p>` +
        `<p><strong>${escaparHtml(c.nombre)}</strong> registró su ingreso al gimnasio.</p>` +
        emailService.detalle([['Fecha y hora', hora], ['Registro', metodo === 'Facial' ? 'Reconocimiento facial' : metodo === 'Biométrico' ? 'Huella' : 'En recepción']]) +
        (imagen ? '<p style="text-align:center;"><img src="cid:foto-ingreso" alt="Foto del ingreso" width="240" style="width:240px; max-width:80%; border-radius:12px;"></p>' +
          '<p style="font-size:12px; color:#777; text-align:center;">Foto tomada por la cámara de ingreso. ' + marca() + ' no la guarda: solo se envía en este correo.</p>' : '') +
        '<p style="font-size:12px; color:#777;">Recibes este aviso porque lo autorizaste en la inscripción. Para dejar de recibirlo, avísanos en recepción.</p>'),
      attachments: imagen ? [{ filename: 'ingreso.jpg', content: imagen, cid: 'foto-ingreso', contentType: 'image/jpeg' }] : []
    });
    if (enviado) await pool.query('UPDATE asistencias SET aviso_apoderado_en = NOW() WHERE id = ?', [asistenciaId]);
    return enviado;
  } catch (e) {
    console.error('[aviso apoderado]', e.message);
    return false;
  }
}

module.exports = { actualizar, avisarIngreso, recortarRostro };
