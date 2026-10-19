// =============================================
// GIRL FIT - Equipos autorizados para el panel del personal
// =============================================
// La web, la app de las clientas y Mi cuenta son públicas. El panel (login, pantallas y API interna) solo responde
// en la laptop del gimnasio (petición directa a localhost, sin pasar por el túnel) o en un equipo autorizado.
// Autorizar: el admin genera un código de un solo uso (15 min) y en el equipo nuevo se escribe en /equipo; ese
// equipo recibe una cookie httpOnly. En la base solo quedan huellas SHA-256 del código y del token.
const crypto = require('crypto');
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');

const COOKIE = 'gf_equipo';
const DURACION_MS = 400 * 24 * 60 * 60 * 1000; // máximo que permiten los navegadores
const VIGENCIA_CODIGO_MIN = 15;
const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sin 0/O ni 1/I/L: se dictan sin confusión
const huella = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
// Tiempo real: la lista de Configuración se actualiza sola (solo se avisa el área; los datos piden sesión de Admin)
const avisar = () => require('../sockets/web').avisarWeb(['equipos']);
const normalizar = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// Laptop del gimnasio: la petición llega directo (no por el túnel de Tailscale, que agrega X-Forwarded-For)
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const esLocal = (req) => !req.headers['x-forwarded-for'] && LOOPBACK.has(req.socket && req.socket.remoteAddress);

function leerCookie(req) {
  const m = new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]{20,100})`).exec(req.headers.cookie || '');
  return m ? m[1] : null;
}

// Equipo autorizado de esta petición (o null). Actualiza "último uso" como mucho una vez por minuto.
async function equipoDe(req) {
  const token = leerCookie(req);
  if (!token) return null;
  const [[e]] = await pool.query("SELECT id, nombre, usado_en FROM equipos_autorizados WHERE token_hash = ? AND estado = 'Activo'", [huella(token)]);
  if (!e) return null;
  if (!e.usado_en || Date.now() - new Date(e.usado_en).getTime() > 60000) {
    await pool.query('UPDATE equipos_autorizados SET usado_en = NOW(), ip = ? WHERE id = ?', [String(req.ip || '').slice(0, 45), e.id]);
  }
  return e;
}

async function permitido(req) {
  if (String(process.env.EQUIPOS_AUTORIZADOS || 'true').toLowerCase() === 'false') return true;
  return esLocal(req) || !!(await equipoDe(req));
}

// Admin: código para autorizar un equipo nuevo (se muestra una sola vez)
async function generarCodigo(nombre, usuarioId) {
  const n = String(nombre || '').trim().replace(/\s+/g, ' ');
  if (n.length < 2 || n.length > 80) throw new AppError('Ponle un nombre al equipo (por ejemplo: "Celular de Ana" o "Tablet recepción").');
  let codigo = '';
  for (const b of crypto.randomBytes(8)) codigo += LETRAS[b % LETRAS.length];
  const [r] = await pool.query(
    "INSERT INTO equipos_autorizados (nombre, estado, codigo_hash, codigo_vence, creado_por) VALUES (?, 'Pendiente', ?, NOW() + INTERVAL ? MINUTE, ?)",
    [n, huella(codigo), VIGENCIA_CODIGO_MIN, usuarioId || null]);
  avisar();
  return { id: r.insertId, nombre: n, codigo: `${codigo.slice(0, 4)}-${codigo.slice(4)}`, vence_minutos: VIGENCIA_CODIGO_MIN };
}

// En el equipo nuevo: canjea el código por la autorización (cookie)
async function vincular(req, res, codigo) {
  const c = normalizar(codigo);
  if (c.length !== 8) throw new AppError('El código tiene 8 letras y números (por ejemplo: K7P3-9QXM).');
  const [[e]] = await pool.query(
    "SELECT id, nombre FROM equipos_autorizados WHERE codigo_hash = ? AND estado = 'Pendiente' AND codigo_vence > NOW()", [huella(c)]);
  if (!e) throw new AppError('Código incorrecto o vencido. Pide uno nuevo al administrador.');
  const token = crypto.randomBytes(32).toString('base64url');
  await pool.query(
    "UPDATE equipos_autorizados SET estado = 'Activo', codigo_hash = NULL, codigo_vence = NULL, token_hash = ?, activado_en = NOW(), usado_en = NOW(), ip = ?, agente = ? WHERE id = ?",
    [huella(token), String(req.ip || '').slice(0, 45), String(req.get('user-agent') || '').slice(0, 200), e.id]);
  res.cookie(COOKIE, token, { maxAge: DURACION_MS, httpOnly: true, sameSite: 'lax', secure: req.secure, path: '/' });
  avisar();
  return e;
}

async function listar() {
  const [filas] = await pool.query(
    `SELECT e.id, e.nombre, e.estado, u.nombre AS creado_por, DATE_FORMAT(e.creado_en, '%d/%m/%Y %H:%i') AS creado,
            DATE_FORMAT(e.activado_en, '%d/%m/%Y %H:%i') AS activado, DATE_FORMAT(e.usado_en, '%d/%m/%Y %H:%i') AS usado, e.agente,
            (e.estado = 'Pendiente' AND e.codigo_vence <= NOW()) AS codigo_vencido
     FROM equipos_autorizados e LEFT JOIN usuarios u ON u.id = e.creado_por
     WHERE e.estado <> 'Eliminado'
     ORDER BY FIELD(e.estado, 'Activo', 'Pendiente', 'Revocado'), e.id DESC`);
  return filas.map(f => ({ ...f, codigo_vencido: !!f.codigo_vencido }));
}

async function revocar(id) {
  const [[e]] = await pool.query("SELECT id, nombre FROM equipos_autorizados WHERE id = ? AND estado IN ('Pendiente', 'Activo')", [id]);
  if (!e) throw new AppError('Equipo no encontrado', 404);
  await pool.query("UPDATE equipos_autorizados SET estado = 'Revocado', token_hash = NULL, codigo_hash = NULL WHERE id = ?", [id]);
  avisar();
  return e;
}

// Quitar el equipo de la lista (borrado lógico: queda en la base como "Eliminado"; si estaba autorizado, deja de
// estarlo al instante porque se borra la huella de su token)
async function eliminar(id) {
  const [[e]] = await pool.query("SELECT id, nombre FROM equipos_autorizados WHERE id = ? AND estado <> 'Eliminado'", [id]);
  if (!e) throw new AppError('Equipo no encontrado', 404);
  await pool.query("UPDATE equipos_autorizados SET estado = 'Eliminado', eliminado_en = NOW(), token_hash = NULL, codigo_hash = NULL WHERE id = ?", [id]);
  avisar();
  return e;
}

module.exports = { esLocal, equipoDe, permitido, generarCodigo, vincular, listar, revocar, eliminar, COOKIE };
