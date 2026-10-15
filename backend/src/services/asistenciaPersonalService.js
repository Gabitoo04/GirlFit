// =============================================
// GIRL FIT - Asistencia del personal (entrada y salida con la cámara de Asistencia Facial)
// =============================================
// La cámara reconoce al trabajador por su foto de perfil (Mi perfil). Cada vez que lo reconoce:
//   - si no tiene una entrada abierta hoy -> registra la ENTRADA
//   - si tiene una entrada abierta de hace más de MIN_PARA_SALIDA minutos -> registra la SALIDA
//   - si entró hace poco -> no hace nada (pasó otra vez frente a la cámara)
// Una entrada que quedó abierta de un día anterior se ignora (olvidó marcar su salida).
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const { FECHA, fechaLocal } = require('../utils/constantes');

const MIN_PARA_SALIDA = Number(process.env.PERSONAL_MIN_PARA_SALIDA) || 30;

async function marcar(usuarioId, metodo = 'Facial') {
  const [[u]] = await pool.query("SELECT id, nombre FROM usuarios WHERE id = ? AND estado = 'Activo'", [usuarioId]);
  if (!u) throw new AppError('Trabajador no encontrado', 404);
  const [[abierta]] = await pool.query(
    `SELECT id, TIMESTAMPDIFF(MINUTE, entrada, NOW()) AS minutos, DATE_FORMAT(entrada, '%H:%i') AS hora
     FROM asistencias_personal WHERE usuario_id = ? AND salida IS NULL AND DATE(entrada) = CURDATE()
     ORDER BY entrada DESC LIMIT 1`, [usuarioId]);
  if (!abierta) {
    const [r] = await pool.query('INSERT INTO asistencias_personal (usuario_id, metodo) VALUES (?, ?)', [usuarioId, metodo]);
    const [[a]] = await pool.query("SELECT DATE_FORMAT(entrada, '%H:%i') AS hora FROM asistencias_personal WHERE id = ?", [r.insertId]);
    return { tipo: 'entrada', id: r.insertId, nombre: u.nombre, hora: a.hora, mensaje: `Entrada registrada a las ${a.hora}` };
  }
  if (abierta.minutos < MIN_PARA_SALIDA) {
    return { tipo: 'ya_registrada', id: abierta.id, nombre: u.nombre, hora: abierta.hora, mensaje: `Ya marcó su entrada a las ${abierta.hora}` };
  }
  await pool.query('UPDATE asistencias_personal SET salida = NOW() WHERE id = ?', [abierta.id]);
  const [[s]] = await pool.query("SELECT DATE_FORMAT(salida, '%H:%i') AS hora FROM asistencias_personal WHERE id = ?", [abierta.id]);
  return { tipo: 'salida', id: abierta.id, nombre: u.nombre, hora: s.hora, mensaje: `Salida registrada a las ${s.hora} (entró a las ${abierta.hora})` };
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
            IF(a.salida IS NULL, NULL, TIMESTAMPDIFF(MINUTE, a.entrada, a.salida)) AS minutos
     FROM asistencias_personal a JOIN usuarios u ON u.id = a.usuario_id
     WHERE a.entrada >= ? AND a.entrada < (? + INTERVAL 1 DAY)
     ORDER BY a.entrada DESC`, [desde, hasta]);
  const porUsuario = new Map();
  for (const f of filas) {
    f.tiene_foto = !!f.tiene_foto;
    const r = porUsuario.get(f.usuario_id) || { usuario_id: f.usuario_id, nombre: f.nombre, perfil: f.perfil, tiene_foto: f.tiene_foto, foto_version: f.foto_version, dias: new Set(), minutos: 0, sin_salida: 0 };
    r.dias.add(f.fecha);
    if (f.minutos === null) r.sin_salida++; else r.minutos += Number(f.minutos);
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

module.exports = { marcar, listar, vinculados, MIN_PARA_SALIDA };
