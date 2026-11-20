// =============================================
// GIRL FIT - "Mantener mi sesión en este dispositivo" (Mi cuenta / app de las clientas)
// =============================================
// El celular guarda un token aleatorio en una cookie httpOnly (la página no puede leerla) de 30 días que se
// renueva con el uso. En la base solo queda su huella SHA-256. Cada vez que se usa se vuelven a calcular las
// cuentas con el documento con que ingresó: si la dieron de baja o ya no es apoderado, el token deja de servir.
// "Salir" lo borra, y crear una contraseña nueva borra los de todos sus dispositivos.
const crypto = require('crypto');
const { pool } = require('../config/db');

const COOKIE = 'gf_cuenta';
const DIAS = 30;
const MS = DIAS * 24 * 60 * 60 * 1000;
const huella = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');

// En el navegador viaja en la cookie; la app del celular (React Native) lo manda en "Authorization: Bearer …"
function leerCookie(req) {
  const b = /^Bearer\s+([A-Za-z0-9_-]{20,100})$/.exec(req.headers.authorization || '');
  if (b) return b[1];
  const m = new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]{20,100})`).exec(req.headers.cookie || '');
  return m ? m[1] : null;
}
function ponerCookie(req, res, token) {
  res.cookie(COOKIE, token, { maxAge: MS, httpOnly: true, sameSite: 'lax', secure: req.secure, path: '/api/publico/mi-cuenta' });
}
function borrarCookie(req, res) {
  res.clearCookie(COOKIE, { httpOnly: true, sameSite: 'lax', secure: req.secure, path: '/api/publico/mi-cuenta' });
}

async function recordar(req, res, { documento, contacto }) {
  const token = crypto.randomBytes(32).toString('base64url');
  await pool.query(
    'INSERT INTO mi_cuenta_dispositivos (token_hash, documento, contacto, agente, vence_en) VALUES (?, ?, ?, ?, NOW() + INTERVAL ? DAY)',
    [huella(token), String(documento).trim().toUpperCase(), String(contacto).trim().toLowerCase(), String(req.get('user-agent') || '').slice(0, 200), DIAS]);
  ponerCookie(req, res, token);
  return token;
}

// Si la sesión no tiene cuentas y el dispositivo tiene un token vigente, las recupera (y renueva el plazo)
async function restaurar(req, res, cuentasDe) {
  if (req.session.cuentas && req.session.cuentas.length) return;
  const token = leerCookie(req);
  if (!token) return;
  const [[d]] = await pool.query('SELECT id, documento, contacto FROM mi_cuenta_dispositivos WHERE token_hash = ? AND vence_en > NOW()', [huella(token)]);
  if (!d) { borrarCookie(req, res); return; }
  let ids = [];
  try { ({ ids } = await cuentasDe(d.documento, d.contacto)); } catch (e) { ids = []; }
  if (!ids.length) {
    await pool.query('DELETE FROM mi_cuenta_dispositivos WHERE id = ?', [d.id]);
    borrarCookie(req, res);
    return;
  }
  req.session.cuentas = ids;
  req.session.cuentasDesde = Date.now();
  req.session.documentoMiCuenta = d.documento; // de quien ingresó (eliminar su cuenta desde Mi perfil)
  await pool.query('UPDATE mi_cuenta_dispositivos SET usado_en = NOW(), vence_en = NOW() + INTERVAL ? DAY WHERE id = ?', [DIAS, d.id]);
  ponerCookie(req, res, token);
}

// La app del celular no tiene cookie de sesión en el WebSocket: manda su token y se calculan sus cuentas
// (solo se leen; no se renueva nada)
async function cuentasDeToken(token, cuentasDe) {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(String(token || ''))) return [];
  const [[d]] = await pool.query('SELECT documento, contacto FROM mi_cuenta_dispositivos WHERE token_hash = ? AND vence_en > NOW()', [huella(token)]);
  if (!d) return [];
  try { return (await cuentasDe(d.documento, d.contacto)).ids || []; } catch (e) { return []; }
}

async function olvidar(req, res) {
  const token = leerCookie(req);
  if (!token) return; // este dispositivo no estaba recordado
  await pool.query('DELETE FROM mi_cuenta_dispositivos WHERE token_hash = ?', [huella(token)]);
  borrarCookie(req, res);
}

module.exports = { recordar, restaurar, olvidar, cuentasDeToken, COOKIE, DIAS };
