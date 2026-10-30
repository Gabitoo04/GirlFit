// =============================================
// GIRL FIT - Recuperación de contraseña del personal
// =============================================
// Código de 6 dígitos por correo (15 min, 5 intentos, máx. 1 por minuto). Las respuestas no revelan
// si un correo existe.
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const emailService = require('./emailService');
const bitacoraService = require('./bitacoraService');

const MAX_INTENTOS_CODIGO = 5;
const CODIGO_INVALIDO = 'Código inválido o expirado. Solicita uno nuevo si es necesario.';

async function usuarioActivo(correo) {
  const [[u]] = await pool.execute('SELECT id, nombre FROM usuarios WHERE correo = ? AND estado = "Activo"', [String(correo || '').trim()]);
  return u || null;
}

// Envía un código nuevo (si el correo existe). No lanza error si no existe.
async function solicitar(correo, ip) {
  const usuario = await usuarioActivo(correo);
  if (!usuario) return;
  const [recientes] = await pool.execute(
    'SELECT id FROM codigos_recuperacion WHERE usuario_id = ? AND creado_en > (NOW() - INTERVAL 1 MINUTE) LIMIT 1', [usuario.id]);
  if (recientes.length) return;

  const codigo = String(crypto.randomInt(100000, 1000000));
  await pool.execute('UPDATE codigos_recuperacion SET usado = 1 WHERE usuario_id = ? AND usado = 0', [usuario.id]);
  await pool.execute('INSERT INTO codigos_recuperacion (usuario_id, codigo, expira_en) VALUES (?, ?, NOW() + INTERVAL 15 MINUTE)', [usuario.id, codigo]);
  if (process.env.GMAIL_USER || process.env.CORREO_SIMULADO === '1') await emailService.enviarCodigoRecuperacion(String(correo).trim(), codigo);
  else console.warn(`[RECUPERACIÓN] Sin GMAIL_USER configurado. Código para ${correo}: ${codigo}`); // solo desarrollo
  await bitacoraService.registrar(usuario.id, 'RECUPERACION', 'Solicitó código de recuperación de contraseña', { modulo: 'auth', entidad: 'usuarios', entidad_id: usuario.id, ip });
}

// Valida el código. Cada fallo suma un intento; al 5.º el código queda inutilizado.
async function validar(correo, codigo, consumir) {
  const usuario = await usuarioActivo(correo);
  if (!usuario) throw new AppError(CODIGO_INVALIDO);
  const [[c]] = await pool.execute(
    'SELECT id, codigo, intentos FROM codigos_recuperacion WHERE usuario_id = ? AND usado = 0 AND expira_en > NOW() ORDER BY id DESC LIMIT 1', [usuario.id]);
  if (!c) throw new AppError(CODIGO_INVALIDO);
  // El intento se reserva ANTES de comparar y en un solo paso: con muchos intentos a la vez solo se revisan 5
  // (un código con 5 intentos ya no se puede reservar: queda inutilizado)
  const [reserva] = await pool.execute(
    'UPDATE codigos_recuperacion SET intentos = intentos + 1 WHERE id = ? AND usado = 0 AND intentos < ?', [c.id, MAX_INTENTOS_CODIGO]);
  if (reserva.affectedRows !== 1) throw new AppError(CODIGO_INVALIDO + ' Se agotaron los intentos: solicita un código nuevo.');
  const ingresado = Buffer.from(String(codigo || '').padEnd(6).slice(0, 6));
  const esperado = Buffer.from(c.codigo.padEnd(6));
  if (!crypto.timingSafeEqual(ingresado, esperado)) {
    await pool.execute('UPDATE codigos_recuperacion SET usado = 1 WHERE id = ? AND intentos >= ?', [c.id, MAX_INTENTOS_CODIGO]);
    const [[{ intentos }]] = await pool.execute('SELECT intentos FROM codigos_recuperacion WHERE id = ?', [c.id]);
    const restantes = Math.max(0, MAX_INTENTOS_CODIGO - intentos);
    throw new AppError(CODIGO_INVALIDO + (restantes > 0 ? ` Te quedan ${restantes} intento(s).` : ' Se agotaron los intentos: solicita un código nuevo.'));
  }
  // Acertar no gasta intentos: quien acierta en el 5.º puede igual cambiar su contraseña en el paso siguiente
  await pool.execute('UPDATE codigos_recuperacion SET intentos = intentos - 1 WHERE id = ?', [c.id]);
  if (consumir) {
    // Solo una petición puede usarlo (dos cambios de contraseña a la vez con el mismo código: gana uno)
    const [uso] = await pool.execute('UPDATE codigos_recuperacion SET usado = 1 WHERE id = ? AND usado = 0', [c.id]);
    if (uso.affectedRows !== 1) throw new AppError(CODIGO_INVALIDO);
  }
  return usuario.id;
}

async function restablecer(correo, codigo, nueva, ip) {
  nueva = String(nueva || '');
  if (nueva.length < 8 || !/[A-Za-z]/.test(nueva) || !/[0-9]/.test(nueva)) throw new AppError('La contraseña debe tener al menos 8 caracteres, con letras y números.');
  const usuarioId = await validar(correo, codigo, true);
  await pool.execute('UPDATE usuarios SET password_hash = ?, intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id = ?', [await bcrypt.hash(nueva, 10), usuarioId]);
  await bitacoraService.registrar(usuarioId, 'RECUPERACION', 'Restableció su contraseña con código de recuperación', { modulo: 'auth', entidad: 'usuarios', entidad_id: usuarioId, ip });
}

module.exports = { solicitar, validar, restablecer };
