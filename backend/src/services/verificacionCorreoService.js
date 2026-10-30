// =============================================
// GIRL FIT - Verificación de correo con código de 6 dígitos
// =============================================
// 1) solicitar(correo): envía un código (vence en 15 min; máx. 1 por minuto y 5 por hora por correo).
// 2) verificar(correo, codigo): con el código correcto entrega un token (válido 60 min) que prueba que
//    el correo es de quien se registra. Solo se guardan hashes, nunca el código ni el token.
// En pruebas automáticas: CORREO_SIMULADO=1 y VERIFICACION_CODIGO_FIJO (nunca en producción).
const crypto = require('crypto');
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const validar = require('../utils/validar');
const emailService = require('./emailService');

const VIGENCIA_CODIGO_MIN = 15;
const VIGENCIA_TOKEN_MIN = 60;
const MAX_INTENTOS = 5;
const sha = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
const hashCodigo = (correo, codigo) => sha(`${correo}:${codigo}`);

// Topes de envío (protegen la cuota de Gmail del gimnasio y evitan usarlo para mandar correos a cualquiera):
//   - en total, por hora (todos los códigos: web, Mi cuenta y recepción)
//   - por conexión, por hora (solo la web pública: la recepción comparte la conexión del gimnasio)
const limite = (variable, porDefecto) => Number(process.env[variable]) || porDefecto;
const enviando = new Set(); // correos con un envío en curso: dos pedidos a la vez no mandan dos códigos

// enviar(correo, codigo): correo propio en lugar del genérico (por ejemplo, los términos con el código)
// publico: lo pidió la página web o Mi cuenta (cuenta para el tope por conexión)
async function solicitar(correoTexto, ip = null, { enviar = null, publico = false } = {}) {
  const correo = validar.correo(correoTexto, { obligatorio: true });
  if (enviando.has(correo)) throw new AppError('Ya te enviamos un código hace un momento. Espera un minuto para pedir otro.', 429);
  enviando.add(correo);
  try {
    return await enviarCodigo(correo, ip, { enviar, publico });
  } finally {
    enviando.delete(correo);
  }
}

async function enviarCodigo(correo, ip, { enviar, publico }) {
  const [[total]] = await pool.query(
    `SELECT COUNT(*) AS hora, SUM(ip = ?) AS ip_hora FROM verificaciones_correo WHERE creado_en > NOW() - INTERVAL 1 HOUR`, [ip]);
  if (Number(total.hora) >= limite('WEB_LIMITE_CORREOS_HORA', 200)) {
    console.warn(`[seguridad] Tope de códigos por correo alcanzado (${total.hora} en la última hora)`);
    throw new AppError('Por ahora no podemos enviar más códigos. Intenta en un rato o acércate a recepción.', 503);
  }
  if (publico && ip && Number(total.ip_hora) >= limite('WEB_LIMITE_CORREOS_IP', 10)) {
    throw new AppError('Pediste demasiados códigos desde tu conexión. Intenta en una hora.', 429);
  }
  const [[ultimos]] = await pool.query(
    `SELECT SUM(creado_en > NOW() - INTERVAL 1 MINUTE) AS minuto, COUNT(*) AS hora
     FROM verificaciones_correo WHERE correo = ? AND creado_en > NOW() - INTERVAL 1 HOUR`, [correo]);
  if (Number(ultimos.minuto) > 0) throw new AppError('Ya te enviamos un código hace un momento. Espera un minuto para pedir otro.', 429);
  if (Number(ultimos.hora) >= 5) throw new AppError('Pediste demasiados códigos para este correo. Intenta en una hora.', 429);

  const fijo = process.env.CORREO_SIMULADO === '1' && process.env.VERIFICACION_CODIGO_FIJO;
  const codigo = fijo || String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  if (!emailService.correoConfigurado()) throw new AppError('El envío de correos no está configurado en el gimnasio. Intenta más tarde.', 503);
  const enviado = enviar ? await enviar(correo, codigo) : await emailService.enviarCodigoVerificacion(correo, codigo);
  if (!enviado) throw new AppError('No pudimos enviar el correo. Revisa que esté bien escrito.', 502);

  await pool.query(
    `INSERT INTO verificaciones_correo (correo, codigo_hash, expira_en, ip) VALUES (?, ?, NOW() + INTERVAL ${VIGENCIA_CODIGO_MIN} MINUTE, ?)`,
    [correo, hashCodigo(correo, codigo), ip]);
  return { correo, vence_minutos: VIGENCIA_CODIGO_MIN };
}

async function verificar(correoTexto, codigoTexto) {
  const correo = validar.correo(correoTexto, { obligatorio: true });
  const codigo = String(codigoTexto || '').replace(/\D/g, '');
  const [[v]] = await pool.query(
    `SELECT id, codigo_hash, intentos FROM verificaciones_correo
     WHERE correo = ? AND verificado_en IS NULL AND expira_en > NOW() ORDER BY id DESC LIMIT 1`, [correo]);
  if (!v) throw new AppError('El código venció o no existe. Pide uno nuevo.');
  // El intento se reserva ANTES de comparar y en un solo paso: con muchos intentos a la vez solo pasan MAX_INTENTOS
  const [reserva] = await pool.query(
    'UPDATE verificaciones_correo SET intentos = intentos + 1 WHERE id = ? AND verificado_en IS NULL AND intentos < ?', [v.id, MAX_INTENTOS]);
  if (reserva.affectedRows !== 1) throw new AppError('Demasiados intentos con este código. Pide uno nuevo.', 429);
  if (codigo.length !== 6 || hashCodigo(correo, codigo) !== v.codigo_hash) {
    const [[{ intentos }]] = await pool.query('SELECT intentos FROM verificaciones_correo WHERE id = ?', [v.id]);
    const quedan = Math.max(0, MAX_INTENTOS - intentos);
    throw new AppError(quedan ? `Código incorrecto. Te quedan ${quedan} intento(s).` : 'Código incorrecto. Se agotaron los intentos: pide un código nuevo.');
  }
  const token = crypto.randomBytes(24).toString('hex');
  // Solo una petición puede marcarlo como verificado (dos aciertos a la vez no dan dos verificaciones)
  const [marca] = await pool.query('UPDATE verificaciones_correo SET verificado_en = NOW(), token_hash = ? WHERE id = ? AND verificado_en IS NULL', [sha(token), v.id]);
  if (marca.affectedRows !== 1) throw new AppError('El código ya se usó. Pide uno nuevo.');
  return { correo, verificacion: token };
}

// Lanza error si el token no corresponde a ese correo o venció
async function exigirToken(correoTexto, token) {
  const correo = validar.correo(correoTexto, { obligatorio: true });
  if (!token) throw new AppError('Primero verifica tu correo con el código que te enviamos.', 403, { requiere_verificacion: true });
  const [[v]] = await pool.query(
    `SELECT id FROM verificaciones_correo WHERE token_hash = ? AND correo = ? AND verificado_en > NOW() - INTERVAL ${VIGENCIA_TOKEN_MIN} MINUTE`,
    [sha(token), correo]);
  if (!v) throw new AppError('La verificación de tu correo venció. Vuelve a verificarlo.', 403, { requiere_verificacion: true });
  return correo;
}

async function marcarCliente(clienteId, correo) {
  await pool.query('UPDATE clientes SET correo_verificado = 1 WHERE id = ? AND correo = ?', [clienteId, correo]);
}

module.exports = { solicitar, verificar, exigirToken, marcarCliente };
