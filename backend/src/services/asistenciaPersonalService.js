// =============================================
// GIRL FIT - Asistencia del personal
// =============================================
// ENTRADA y SALIDA: con su huella en recepción (Asistencias -> Marcar con huella) o, como respaldo, desde el menú de
//   su foto ("Iniciar mi turno" / "Terminar mi turno"); la salida también al cerrar sesión. El personal no marca con
//   la cámara (solo clientas). Cada registro guarda cómo se marcó (Huella o Manual) para que el admin lo vea.
// ENTRENAMIENTO: quien tiene contrato en planta 100% entrena gratis, nunca durante su turno (supervisa a las
//   clientas). Queda como tipo 'Entrenamiento': no suma horas trabajadas.
//   Tras terminar un turno no se abre otro hasta pasados MIN_NUEVO_TURNO minutos.
// El administrador corrige, agrega o borra registros en Usuarios (queda en la bitácora).
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const { FECHA, fechaLocal } = require('../utils/constantes');

// Tiempo real: Usuarios (asistencia del personal) y el menú del avatar se actualizan solos
const avisar = () => require('../sockets/web').avisarWeb(['personal']);

const MIN_NUEVO_TURNO = Number(process.env.PERSONAL_MIN_NUEVO_TURNO) || 60;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

async function trabajador(usuarioId) {
  const [[u]] = await pool.query("SELECT id, nombre, perfil FROM usuarios WHERE id = ? AND estado = 'Activo'", [usuarioId]);
  if (!u) throw new AppError('Trabajador no encontrado', 404);
  return u;
}

async function turnoAbierto(usuarioId) {
  const [[t]] = await pool.query(
    `SELECT id, DATE_FORMAT(entrada, '%H:%i') AS desde, TIMESTAMPDIFF(MINUTE, entrada, NOW()) AS minutos
     FROM asistencias_personal WHERE usuario_id = ? AND tipo = 'Turno' AND eliminado_en IS NULL AND salida IS NULL AND DATE(entrada) = CURDATE()
     ORDER BY entrada DESC LIMIT 1`, [usuarioId]);
  return t || null;
}

// Abre el turno del trabajador (si no tiene uno abierto ni terminó uno hace muy poco)
async function marcar(usuarioId, metodo = 'Manual') {
  const u = await trabajador(usuarioId);
  const abierto = await turnoAbierto(usuarioId);
  if (abierto) return { tipo: 'en_turno', id: abierto.id, nombre: u.nombre, hora: abierto.desde, mensaje: `En turno desde las ${abierto.desde}` };
  const [[recien]] = await pool.query(
    `SELECT DATE_FORMAT(salida, '%H:%i') AS hora FROM asistencias_personal
     WHERE usuario_id = ? AND tipo = 'Turno' AND eliminado_en IS NULL AND salida IS NOT NULL AND salida >= NOW() - INTERVAL ? MINUTE ORDER BY salida DESC LIMIT 1`, [usuarioId, MIN_NUEVO_TURNO]);
  if (recien) return { tipo: 'turno_terminado', nombre: u.nombre, hora: recien.hora, mensaje: `Terminó su turno a las ${recien.hora}` };
  const [r] = await pool.query('INSERT INTO asistencias_personal (usuario_id, metodo) VALUES (?, ?)', [usuarioId, metodo]);
  const [[a]] = await pool.query("SELECT DATE_FORMAT(entrada, '%H:%i') AS hora FROM asistencias_personal WHERE id = ?", [r.insertId]);
  avisar();
  return { tipo: 'entrada', id: r.insertId, nombre: u.nombre, hora: a.hora, mensaje: `Entrada registrada a las ${a.hora}` };
}

// Mi turno de hoy (menú del avatar): abierto o no, y lo trabajado hoy. manual: todos inician su turno a mano

async function miTurno(usuarioId) {
  await trabajador(usuarioId);
  const abierto = await turnoAbierto(usuarioId);
  const [[hoy]] = await pool.query(
    `SELECT COALESCE(SUM(TIMESTAMPDIFF(MINUTE, entrada, COALESCE(salida, NOW()))), 0) AS minutos
     FROM asistencias_personal WHERE usuario_id = ? AND tipo = 'Turno' AND eliminado_en IS NULL AND DATE(entrada) = CURDATE()`, [usuarioId]);
  return { abierto: !!abierto, desde: abierto ? abierto.desde : null, minutos_hoy: Number(hoy.minutos), manual: true };
}

// Entrada a mano (menú de la foto → Iniciar mi turno)
async function iniciarTurno(usuarioId) {
  const r = await marcar(usuarioId, 'Manual');
  if (r.tipo !== 'entrada') throw new AppError(r.tipo === 'en_turno' ? `Ya estás en turno desde las ${r.hora}.` : `${r.mensaje}: podrás iniciar otro turno más tarde.`);
  return { ...r, ...(await miTurno(usuarioId)) };
}

// Entrenamiento gratis (contrato en planta 100%): uno por día y nunca con el turno abierto
async function entrenar(usuarioId, metodo = 'Huella') {
  const [[u]] = await pool.query("SELECT id, nombre, contrato_planta FROM usuarios WHERE id = ? AND estado = 'Activo'", [usuarioId]);
  if (!u) throw new AppError('Trabajador no encontrado', 404);
  if (!u.contrato_planta) throw new AppError('Solo el personal con contrato en planta 100% entrena gratis. Si es socia, marca su ingreso como clienta.', 403);
  const abierto = await turnoAbierto(usuarioId);
  if (abierto) throw new AppError(`Estás en tu turno desde las ${abierto.desde}: durante el turno no se entrena. Termina tu turno primero.`, 409);
  const [[hoy]] = await pool.query(
    "SELECT DATE_FORMAT(entrada, '%H:%i') AS hora FROM asistencias_personal WHERE usuario_id = ? AND tipo = 'Entrenamiento' AND eliminado_en IS NULL AND DATE(entrada) = CURDATE() LIMIT 1", [usuarioId]);
  if (hoy) return { tipo: 'ya_entreno', nombre: u.nombre, hora: hoy.hora, mensaje: `Ya registró su entrenamiento hoy a las ${hoy.hora}` };
  const [r] = await pool.query("INSERT INTO asistencias_personal (usuario_id, tipo, metodo, salida) VALUES (?, 'Entrenamiento', ?, NOW())", [usuarioId, metodo]);
  const [[a]] = await pool.query("SELECT DATE_FORMAT(entrada, '%H:%i') AS hora FROM asistencias_personal WHERE id = ?", [r.insertId]);
  avisar();
  return { tipo: 'entrenamiento', id: r.insertId, nombre: u.nombre, hora: a.hora, mensaje: `Entrenamiento registrado a las ${a.hora}` };
}

// Lo que necesita recepción al reconocer su huella: si está en turno y si entrena gratis
async function situacion(usuarioId) {
  const [[u]] = await pool.query("SELECT id, nombre, contrato_planta FROM usuarios WHERE id = ? AND estado = 'Activo'", [usuarioId]);
  if (!u) return null;
  const abierto = await turnoAbierto(usuarioId);
  return { usuario_id: u.id, nombre: u.nombre, planta: !!u.contrato_planta, en_turno: !!abierto, desde: abierto ? abierto.desde : null };
}

// ¿Esta clienta es del personal y está en su turno? (la cámara no la cuenta como clienta mientras trabaja)
async function clientaEnTurno(clienteId) {
  const [[r]] = await pool.query(
    `SELECT DATE_FORMAT(a.entrada, '%H:%i') AS desde FROM clientes c
     JOIN usuarios u ON u.dni = c.documento AND u.estado = 'Activo'
     JOIN asistencias_personal a ON a.usuario_id = u.id AND a.tipo = 'Turno' AND a.eliminado_en IS NULL AND a.salida IS NULL AND DATE(a.entrada) = CURDATE()
     WHERE c.id = ? LIMIT 1`, [clienteId]);
  return r ? r.desde : null;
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
  if (FECHA.test(fecha || '') && fecha > fechaLocal()) throw new AppError('No se pueden registrar días futuros.');
  fecha = require('../utils/validar').fecha(fecha, { campo: 'La fecha', tipo: 'filtro' });
  if (!HORA.test(entrada || '')) throw new AppError('Hora de entrada inválida (HH:MM).');
  if (salida !== null && salida !== undefined && salida !== '') {
    if (!HORA.test(salida)) throw new AppError('Hora de salida inválida (HH:MM).');
    if (salida <= entrada) throw new AppError('La salida debe ser después de la entrada.');
    return salida;
  }
  return null;
}

// Hoy no se anota una hora que todavía no llega, y un turno no se cruza con otro del mismo trabajador
// (ni queda un segundo turno abierto): si no, las horas trabajadas se cuentan dos veces
async function revisarTurno(usuarioId, fecha, entrada, salida, excluirId = 0) {
  if (fecha === fechaLocal()) {
    const ahora = new Date().toTimeString().slice(0, 5);
    if (entrada > ahora || (salida && salida > ahora)) throw new AppError('Esa hora todavía no llega: no se puede registrar.');
  }
  const desde = `${fecha} ${entrada}:00`;
  const hasta = salida ? `${fecha} ${salida}:00` : null;
  const [[cruce]] = await pool.query(
    `SELECT DATE_FORMAT(entrada, '%H:%i') AS de, DATE_FORMAT(salida, '%H:%i') AS a FROM asistencias_personal
      WHERE usuario_id = ? AND tipo = 'Turno' AND eliminado_en IS NULL AND id <> ? AND DATE(entrada) = ?
        AND (salida IS NULL OR salida > ?) AND (? IS NULL OR entrada < ?) LIMIT 1`,
    [usuarioId, excluirId, fecha, desde, hasta, hasta]);
  if (cruce) throw new AppError(cruce.a ? `Se cruza con su turno de ${cruce.de} a ${cruce.a}.` : `Ya tiene un turno abierto desde las ${cruce.de}.`);
}

async function crear({ usuario_id, fecha, entrada, salida }) {
  const u = await trabajador(Number(usuario_id) || 0);
  const s = validarHoras(fecha, entrada, salida);
  await revisarTurno(u.id, fecha, entrada, s);
  // 'Agregado': lo puso el administrador (distinto de 'Manual', que es la trabajadora desde Mi perfil)
  const [r] = await pool.query("INSERT INTO asistencias_personal (usuario_id, entrada, salida, metodo) VALUES (?, ?, ?, 'Agregado')",
    [u.id, `${fecha} ${entrada}:00`, s ? `${fecha} ${s}:00` : null]);
  avisar();
  return { id: r.insertId, nombre: u.nombre, fecha, entrada, salida: s };
}

async function corregir(id, { entrada, salida }) {
  const [[a]] = await pool.query(
    `SELECT a.id, a.usuario_id, u.nombre, DATE_FORMAT(a.entrada, '%Y-%m-%d') AS fecha FROM asistencias_personal a JOIN usuarios u ON u.id = a.usuario_id WHERE a.id = ? AND a.eliminado_en IS NULL AND a.tipo = 'Turno'`, [id]);
  if (!a) throw new AppError('Registro no encontrado', 404);
  const s = validarHoras(a.fecha, entrada, salida);
  await revisarTurno(a.usuario_id, a.fecha, entrada, s, a.id);
  await pool.query("UPDATE asistencias_personal SET entrada = ?, salida = ?, metodo = IF(metodo = 'Agregado' OR metodo LIKE '%(corregido)', metodo, CONCAT(metodo, ' (corregido)')) WHERE id = ?",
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
  const { fecha } = require('../utils/validar');
  const desde = fecha(q.desde, { campo: 'La fecha "desde"', tipo: 'filtro', obligatorio: false }) || hoy;
  const hasta = fecha(q.hasta, { campo: 'La fecha "hasta"', tipo: 'filtro', obligatorio: false }) || hoy;
  if (desde > hasta) throw new AppError('La fecha inicial no puede ser mayor que la final.');
  const [filas] = await pool.query(
    `SELECT a.id, a.usuario_id, u.nombre, u.perfil, u.foto IS NOT NULL AS tiene_foto, u.foto_version,
            DATE_FORMAT(a.entrada, '%Y-%m-%d') AS fecha, DATE_FORMAT(a.entrada, '%H:%i') AS entrada,
            DATE_FORMAT(a.salida, '%H:%i') AS salida, a.metodo, a.tipo,
            IF(a.salida IS NULL OR a.tipo <> 'Turno', NULL, TIMESTAMPDIFF(MINUTE, a.entrada, a.salida)) AS minutos,
            (a.tipo = 'Turno' AND a.salida IS NULL AND DATE(a.entrada) = CURDATE()) AS en_turno
     FROM asistencias_personal a JOIN usuarios u ON u.id = a.usuario_id
     WHERE a.eliminado_en IS NULL AND a.entrada >= ? AND a.entrada < (? + INTERVAL 1 DAY)
     ORDER BY a.entrada DESC`, [desde, hasta]);
  const porUsuario = new Map();
  for (const f of filas) {
    f.tiene_foto = !!f.tiene_foto; f.en_turno = !!f.en_turno;
    if (f.tipo !== 'Turno') continue; // los entrenamientos se listan pero no suman días ni horas
    const r = porUsuario.get(f.usuario_id) || { usuario_id: f.usuario_id, nombre: f.nombre, perfil: f.perfil, tiene_foto: f.tiene_foto, foto_version: f.foto_version, dias: new Set(), minutos: 0, sin_salida: 0 };
    r.dias.add(f.fecha);
    if (f.minutos !== null) r.minutos += Number(f.minutos); else if (f.en_turno) r.en_turno = true; else r.sin_salida++;
    porUsuario.set(f.usuario_id, r);
  }
  const resumen = [...porUsuario.values()].map(r => ({ ...r, dias: r.dias.size })).sort((a, b) => a.nombre.localeCompare(b.nombre));
  return { desde, hasta, filas, resumen };
}

// Personal activo y quién está en turno ahora (panel de Usuarios)
async function enTurno() {
  const [rows] = await pool.query(
    `SELECT u.id, u.nombre, u.perfil, u.foto IS NOT NULL AS tiene_foto, u.foto_version,
            DATE_FORMAT(MAX(a.entrada), '%H:%i') AS desde
     FROM usuarios u
     LEFT JOIN asistencias_personal a ON a.usuario_id = u.id AND a.tipo = 'Turno' AND a.eliminado_en IS NULL AND a.salida IS NULL AND DATE(a.entrada) = CURDATE()
     WHERE u.estado = 'Activo' GROUP BY u.id ORDER BY u.nombre`);
  return rows.map(r => ({ ...r, tiene_foto: !!r.tiene_foto, en_turno: !!r.desde }));
}

// Un candado por trabajador: un doble clic o dos huellas a la vez no abren dos turnos ni dos entrenamientos
const { conCandado } = require('../utils/candado');
const porTrabajador = (fn) => (usuarioId, ...a) => conCandado('personal:' + (Number(usuarioId) || 0), () => fn(usuarioId, ...a));
module.exports = { marcar: porTrabajador(marcar), miTurno, iniciarTurno: porTrabajador(iniciarTurno), terminarTurno, entrenar: porTrabajador(entrenar),
  situacion, clientaEnTurno, crear, corregir, eliminar, listar, enTurno, MIN_NUEVO_TURNO };
