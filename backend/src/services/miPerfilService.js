// =============================================
// GIRL FIT - Mi perfil (personal del panel)
// =============================================
// Foto de perfil (avatar de arriba a la derecha), datos de contacto, cambiar la contraseña y las horas trabajadas.
// La foto ya no se usa para la cámara: desde el 21/10/2026 el personal marca su turno a mano.
const sharp = require('sharp');
const { pool } = require('../config/db');
const bcrypt = require('bcryptjs');
const { AppError } = require('../utils/errores');
const validar = require('../utils/validar');

const TAM_FOTO = 400;
const MAX_BYTES = 6 * 1024 * 1024;

function decodificar(imagen) {
  const m = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(imagen || ''));
  if (!m) throw new AppError('Sube una imagen JPG, PNG o WEBP.');
  const buf = Buffer.from(m[2], 'base64');
  if (!buf.length || buf.length > MAX_BYTES) throw new AppError('La imagen debe pesar menos de 6 MB.');
  return buf;
}

async function datos(usuarioId) {
  const [[u]] = await pool.query(
    'SELECT id, nombre, correo, celular, dni, perfil, foto IS NOT NULL AS tiene_foto, foto_version FROM usuarios WHERE id = ?', [usuarioId]);
  if (!u) throw new AppError('Usuario no encontrado', 404);
  return { ...u, tiene_foto: !!u.tiene_foto };
}

async function guardarFoto(usuarioId, imagen) {
  let jpeg;
  try {
    jpeg = await sharp(decodificar(imagen)).rotate().resize(TAM_FOTO, TAM_FOTO, { fit: 'cover', position: 'attention' }).jpeg({ quality: 86 }).toBuffer();
  } catch (e) {
    if (e instanceof AppError) throw e;
    throw new AppError('No se pudo leer la imagen. Prueba con otra foto.');
  }
  await pool.query('UPDATE usuarios SET foto = ?, foto_version = foto_version + 1 WHERE id = ?', [jpeg, usuarioId]);
  require('../sockets/web').avisarWeb(['personal']);
  return datos(usuarioId);
}

async function quitarFoto(usuarioId) {
  await pool.query('UPDATE usuarios SET foto = NULL, foto_version = foto_version + 1 WHERE id = ?', [usuarioId]);
  require('../sockets/web').avisarWeb(['personal']);
  return datos(usuarioId);
}

// Celular y correo (el nombre y el DNI los cambia el Admin en Usuarios). El correo es el usuario para entrar.
async function contacto(usuarioId, body) {
  const correo = validar.correo(body.correo, { obligatorio: true });
  const celular = validar.celular(body.celular);
  const [[otro]] = await pool.query("SELECT id FROM usuarios WHERE correo = ? AND id <> ? AND estado <> 'Eliminado'", [correo, usuarioId]);
  if (otro) throw new AppError('Ese correo ya pertenece a otro usuario.');
  await pool.query('UPDATE usuarios SET correo = ?, celular = ? WHERE id = ?', [correo, celular, usuarioId]);
  return datos(usuarioId);
}

// Cambiar mi contraseña: pide la actual (si alguien encuentra la sesión abierta, no puede cambiarla)
async function cambiarClave(usuarioId, { actual, nueva }) {
  const [[u]] = await pool.query('SELECT password_hash FROM usuarios WHERE id = ?', [usuarioId]);
  if (!u) throw new AppError('Usuario no encontrado', 404);
  if (!actual || !(await bcrypt.compare(String(actual), u.password_hash))) throw new AppError('La contraseña actual no es correcta.');
  const clave = validar.contrasena(nueva);
  if (await bcrypt.compare(clave, u.password_hash)) throw new AppError('La nueva contraseña debe ser distinta de la actual.');
  const hash = await bcrypt.hash(clave, 10);
  await pool.query('UPDATE usuarios SET password_hash = ? WHERE id = ?', [hash, usuarioId]);
  // El sello nuevo mantiene abierta la sesión de quien la cambió; sus otras sesiones se cierran
  return { ok: true, sello: require('../middlewares/sesionVigente').sello(hash) };
}

// Mis horas: hoy, últimos 7 días y este mes, y mis turnos del mes (el turno abierto cuenta hasta ahora)
async function horas(usuarioId) {
  const minutos = 'TIMESTAMPDIFF(MINUTE, entrada, COALESCE(salida, NOW()))';
  const [[r]] = await pool.query(
    `SELECT COALESCE(SUM(CASE WHEN DATE(entrada) = CURDATE() THEN ${minutos} END), 0) AS hoy,
            COALESCE(SUM(CASE WHEN entrada >= CURDATE() - INTERVAL 6 DAY THEN ${minutos} END), 0) AS semana,
            COALESCE(SUM(CASE WHEN entrada >= DATE_FORMAT(CURDATE(), '%Y-%m-01') THEN ${minutos} END), 0) AS mes,
            COUNT(DISTINCT CASE WHEN entrada >= DATE_FORMAT(CURDATE(), '%Y-%m-01') THEN DATE(entrada) END) AS dias_mes
     FROM asistencias_personal WHERE usuario_id = ? AND tipo = 'Turno' AND eliminado_en IS NULL AND entrada >= LEAST(CURDATE() - INTERVAL 6 DAY, DATE_FORMAT(CURDATE(), '%Y-%m-01'))`, [usuarioId]);
  const [turnos] = await pool.query(
    `SELECT DATE_FORMAT(entrada, '%Y-%m-%d') AS fecha, DATE_FORMAT(entrada, '%H:%i') AS entrada,
            DATE_FORMAT(salida, '%H:%i') AS salida, ${minutos} AS minutos, salida IS NULL AS abierto
     FROM asistencias_personal WHERE usuario_id = ? AND tipo = 'Turno' AND eliminado_en IS NULL AND entrada >= DATE_FORMAT(CURDATE(), '%Y-%m-01')
     ORDER BY entrada DESC LIMIT 62`, [usuarioId]);
  return {
    hoy: Number(r.hoy), semana: Number(r.semana), mes: Number(r.mes), dias_mes: Number(r.dias_mes),
    turnos: turnos.map(t => ({ ...t, minutos: Number(t.minutos), abierto: !!t.abierto }))
  };
}

async function foto(usuarioId) {
  const [[u]] = await pool.query('SELECT foto FROM usuarios WHERE id = ?', [usuarioId]);
  return u && u.foto ? u.foto : null;
}

module.exports = { datos, guardarFoto, quitarFoto, contacto, cambiarClave, horas, foto };
