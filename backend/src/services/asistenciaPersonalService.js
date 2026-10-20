// =============================================
// GIRL FIT - Asistencia del personal
// =============================================
// ENTRADA: la marca la cámara de Asistencia Facial la primera vez que reconoce al trabajador en el día (por su
//   foto de perfil). Las veces siguientes no registra nada ("En turno desde 08:00"): el personal pasa muchas
//   veces frente a la cámara de recepción durante su turno.
// SALIDA: la marca el propio trabajador con "Terminar mi turno" (menú de su foto) o al cerrar sesión; tras
//   terminar, la cámara no abre otro turno hasta pasados MIN_NUEVO_TURNO minutos (al irse pasa frente a ella).
// El administrador corrige, agrega o borra registros en Usuarios (queda en la bitácora).
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const { FECHA, fechaLocal, esEntrenador } = require('../utils/constantes');

// Tiempo real: Usuarios (asistencia del personal) y el menú del avatar se actualizan solos
const avisar = () => require('../sockets/web').avisarWeb(['personal']);

const MIN_NUEVO_TURNO = Number(process.env.PERSONAL_MIN_NUEVO_TURNO) || 60;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

async function trabajador(usuarioId) {
  const [[u]] = await pool.query("SELECT id, nombre, perfil, asistencia_facial FROM usuarios WHERE id = ? AND estado = 'Activo'", [usuarioId]);
  if (!u) throw new AppError('Trabajador no encontrado', 404);
  return u;
}

async function turnoAbierto(usuarioId) {
  const [[t]] = await pool.query(
    `SELECT id, DATE_FORMAT(entrada, '%H:%i') AS desde, TIMESTAMPDIFF(MINUTE, entrada, NOW()) AS minutos
     FROM asistencias_personal WHERE usuario_id = ? AND eliminado_en IS NULL AND salida IS NULL AND DATE(entrada) = CURDATE()
     ORDER BY entrada DESC LIMIT 1`, [usuarioId]);
  return t || null;
}

// La cámara reconoció al trabajador
async function marcar(usuarioId, metodo = 'Facial') {
  const u = await trabajador(usuarioId);
  const abierto = await turnoAbierto(usuarioId);
  if (abierto) return { tipo: 'en_turno', id: abierto.id, nombre: u.nombre, hora: abierto.desde, mensaje: `En turno desde las ${abierto.desde}` };
  const [[recien]] = await pool.query(
    `SELECT DATE_FORMAT(salida, '%H:%i') AS hora FROM asistencias_personal
     WHERE usuario_id = ? AND eliminado_en IS NULL AND salida IS NOT NULL AND salida >= NOW() - INTERVAL ? MINUTE ORDER BY salida DESC LIMIT 1`, [usuarioId, MIN_NUEVO_TURNO]);
  if (recien) return { tipo: 'turno_terminado', nombre: u.nombre, hora: recien.hora, mensaje: `Terminó su turno a las ${recien.hora}` };
  const [r] = await pool.query('INSERT INTO asistencias_personal (usuario_id, metodo) VALUES (?, ?)', [usuarioId, metodo]);
  const [[a]] = await pool.query("SELECT DATE_FORMAT(entrada, '%H:%i') AS hora FROM asistencias_personal WHERE id = ?", [r.insertId]);
  avisar();
  return { tipo: 'entrada', id: r.insertId, nombre: u.nombre, hora: a.hora, mensaje: `Entrada registrada a las ${a.hora}` };
}

// Mi turno de hoy (menú del avatar): abierto o no, y lo trabajado hoy
// manual: quien no marca con la cámara (las entrenadoras siempre, y quien no lo activó en Mi perfil) inicia su turno
// desde el menú de su foto
const marcaManual = (u) => esEntrenador(u.perfil) || !u.asistencia_facial;

async function miTurno(usuarioId) {
  const u = await trabajador(usuarioId);
  const abierto = await turnoAbierto(usuarioId);
  const [[hoy]] = await pool.query(
    `SELECT COALESCE(SUM(TIMESTAMPDIFF(MINUTE, entrada, COALESCE(salida, NOW()))), 0) AS minutos
     FROM asistencias_personal WHERE usuario_id = ? AND eliminado_en IS NULL AND DATE(entrada) = CURDATE()`, [usuarioId]);
  return { abierto: !!abierto, desde: abierto ? abierto.desde : null, minutos_hoy: Number(hoy.minutos), manual: marcaManual(u) };
}

// Entrada a mano (menú de la foto → Iniciar mi turno)
async function iniciarTurno(usuarioId) {
  const u = await trabajador(usuarioId);
  if (!marcaManual(u)) throw new AppError('Tu entrada la marca la cámara de Asistencia Facial al llegar.');
  const r = await marcar(usuarioId, 'Manual');
  if (r.tipo !== 'entrada') throw new AppError(r.tipo === 'en_turno' ? `Ya estás en turno desde las ${r.hora}.` : `${r.mensaje}: podrás iniciar otro turno más tarde.`);
  return { ...r, ...(await miTurno(usuarioId)) };
}

async function terminarTurno(usuarioId) {
  const abierto = await turnoAbierto(usuarioId);
  if (!abierto) throw new AppError('No tienes un turno abierto hoy.');
  await pool.query('UPDATE asistencias_personal SET salida = NOW() WHERE id = ?', [abierto.id]);
  const [[t]] = await pool.query(
    "SELECT DATE_FORMAT(salida, '%H:%i') AS hasta, TIMESTAMPDIFF(MINUTE, entrada, salida) AS minutos FROM asistencias_personal WHERE id = ?", [abierto.id]);
  avisar();
  return { id: abierto.id, desde: abierto.desde, hasta: t.hasta, minutos: Number(t.minutos), ...(await miTurno(usuarioId)) };
}

// ---------- Correcciones del administrador ----------
function validarHoras(fecha, entrada, salida) {
  if (!FECHA.test(fecha || '')) throw new AppError('Fecha inválida.');
  if (fecha > fechaLocal()) throw new AppError('No se pueden registrar días futuros.');
  if (!HORA.test(entrada || '')) throw new AppError('Hora de entrada inválida (HH:MM).');
  if (salida !== null && salida !== undefined && salida !== '') {
    if (!HORA.test(salida)) throw new AppError('Hora de salida inválida (HH:MM).');
    if (salida <= entrada) throw new AppError('La salida debe ser después de la entrada.');
    return salida;
  }
  return null;
}

async function crear({ usuario_id, fecha, entrada, salida }) {
  const u = await trabajador(Number(usuario_id) || 0);
  const s = validarHoras(fecha, entrada, salida);
  const [r] = await pool.query("INSERT INTO asistencias_personal (usuario_id, entrada, salida, metodo) VALUES (?, ?, ?, 'Manual')",
    [u.id, `${fecha} ${entrada}:00`, s ? `${fecha} ${s}:00` : null]);
  avisar();
  return { id: r.insertId, nombre: u.nombre, fecha, entrada, salida: s };
}

async function corregir(id, { entrada, salida }) {
  const [[a]] = await pool.query(
    `SELECT a.id, u.nombre, DATE_FORMAT(a.entrada, '%Y-%m-%d') AS fecha FROM asistencias_personal a JOIN usuarios u ON u.id = a.usuario_id WHERE a.id = ? AND a.eliminado_en IS NULL`, [id]);
  if (!a) throw new AppError('Registro no encontrado', 404);
  const s = validarHoras(a.fecha, entrada, salida);
  await pool.query("UPDATE asistencias_personal SET entrada = ?, salida = ?, metodo = IF(metodo = 'Manual', 'Manual', CONCAT(metodo, ' (corregido)')) WHERE id = ?",
    [`${a.fecha} ${entrada}:00`, s ? `${a.fecha} ${s}:00` : null, id]);
  avisar();
  return { id: a.id, nombre: a.nombre, fecha: a.fecha, entrada, salida: s };
}

// Borrado lógico: el registro se oculta (y no suma horas) pero queda en la base con quién y cuándo lo eliminó
async function eliminar(id, usuarioId = null) {
  const [[a]] = await pool.query(
    "SELECT a.id, u.nombre, DATE_FORMAT(a.entrada, '%d/%m/%Y %H:%i') AS cuando FROM asistencias_personal a JOIN usuarios u ON u.id = a.usuario_id WHERE a.id = ? AND a.eliminado_en IS NULL", [id]);
  if (!a) throw new AppError('Registro no encontrado', 404);
  await pool.query('UPDATE asistencias_personal SET eliminado_en = NOW(), eliminado_por = ? WHERE id = ?', [usuarioId, id]);
  avisar();
  return a;
}

// Registros del período y total por trabajador (horas con entrada y salida; las abiertas no suman)
async function listar(q = {}) {
  const hoy = fechaLocal();
  const desde = FECHA.test(q.desde || '') ? q.desde : hoy;
  const hasta = FECHA.test(q.hasta || '') ? q.hasta : hoy;
  if (desde > hasta) throw new AppError('La fecha inicial no puede ser mayor que la final.');
  const [filas] = await pool.query(
    `SELECT a.id, a.usuario_id, u.nombre, u.perfil, u.foto IS NOT NULL AS tiene_foto, u.foto_version,
            DATE_FORMAT(a.entrada, '%Y-%m-%d') AS fecha, DATE_FORMAT(a.entrada, '%H:%i') AS entrada,
            DATE_FORMAT(a.salida, '%H:%i') AS salida, a.metodo,
            IF(a.salida IS NULL, NULL, TIMESTAMPDIFF(MINUTE, a.entrada, a.salida)) AS minutos,
            (a.salida IS NULL AND DATE(a.entrada) = CURDATE()) AS en_turno
     FROM asistencias_personal a JOIN usuarios u ON u.id = a.usuario_id
     WHERE a.eliminado_en IS NULL AND a.entrada >= ? AND a.entrada < (? + INTERVAL 1 DAY)
     ORDER BY a.entrada DESC`, [desde, hasta]);
  const porUsuario = new Map();
  for (const f of filas) {
    f.tiene_foto = !!f.tiene_foto; f.en_turno = !!f.en_turno;
    const r = porUsuario.get(f.usuario_id) || { usuario_id: f.usuario_id, nombre: f.nombre, perfil: f.perfil, tiene_foto: f.tiene_foto, foto_version: f.foto_version, dias: new Set(), minutos: 0, sin_salida: 0 };
    r.dias.add(f.fecha);
    if (f.minutos !== null) r.minutos += Number(f.minutos); else if (f.en_turno) r.en_turno = true; else r.sin_salida++;
    porUsuario.set(f.usuario_id, r);
  }
  const resumen = [...porUsuario.values()].map(r => ({ ...r, dias: r.dias.size })).sort((a, b) => a.nombre.localeCompare(b.nombre));
  return { desde, hasta, filas, resumen };
}

// Quién del personal tiene la asistencia con cámara lista (para el panel de Usuarios)
async function vinculados() {
  const [rows] = await pool.query(
    "SELECT id, nombre, perfil, foto IS NOT NULL AS tiene_foto, foto_version, asistencia_facial, descriptor_facial IS NOT NULL AS vinculado FROM usuarios WHERE estado = 'Activo' ORDER BY nombre");
  return rows.map(r => ({ ...r, tiene_foto: !!r.tiene_foto, asistencia_facial: !!r.asistencia_facial, vinculado: !!r.vinculado }));
}

module.exports = { marcar, miTurno, iniciarTurno, terminarTurno, crear, corregir, eliminar, listar, vinculados, MIN_NUEVO_TURNO };
