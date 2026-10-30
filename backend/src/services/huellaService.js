// =============================================
// GIRL FIT - Asistencia con huella (WebAuthn)
// =============================================
// Registro y verificación de huellas con el lector del equipo (Windows Hello u otro lector compatible con
// WebAuthn). El navegador nunca ve la huella: el lector la compara y firma; aquí se guarda solo la llave pública.
// Con el lector de una laptop sirve como prueba (ese lector solo reconoce los dedos registrados en Windows);
// para todas las clientas se usará un lector USB.
const { pool } = require('../config/db');
const { generateAuthenticationOptions, verifyAuthenticationResponse, generateRegistrationOptions, verifyRegistrationResponse } = require('@simplewebauthn/server');
const { AppError } = require('../utils/errores');

function base64urlABytes(texto) {
  return Uint8Array.from(Buffer.from(texto, 'base64url'));
}

function opcionesLogin(rpID) {
  return generateAuthenticationOptions({ rpID, userVerification: 'preferred' });
}

// Devuelve la clienta identificada; lanza error si la huella no es válida o no hay autorización vigente
async function verificarLogin({ respuesta, challenge, origin, rpID }) {
  if (!challenge) throw new AppError('Challenge no encontrado');
  const [[cred]] = await pool.execute('SELECT * FROM credenciales_huella_clientes WHERE credential_id = ? AND cliente_id IS NOT NULL', [respuesta && respuesta.id]);
  if (!cred) throw new AppError('Credencial no registrada en el sistema', 404);

  const verificacion = await verifyAuthenticationResponse({
    response: respuesta, expectedChallenge: challenge, expectedOrigin: origin, expectedRPID: rpID,
    credential: { id: cred.credential_id, publicKey: base64urlABytes(cred.public_key), counter: cred.counter }
  });
  if (!verificacion.verified) throw new AppError('Fallo al verificar la huella');

  await pool.execute('UPDATE credenciales_huella_clientes SET counter = ? WHERE id = ?', [verificacion.authenticationInfo.newCounter, cred.id]);
  const [[cliente]] = await pool.execute(
    "SELECT nombre FROM clientes WHERE id = ? AND estado <> 'Eliminado' AND consentimiento_biometrico = 1", [cred.cliente_id]);
  if (!cliente) throw new AppError('Cliente no encontrado, eliminado o sin autorización biométrica', 404);
  return { cliente_id: cred.cliente_id, nombre: cliente.nombre };
}

// ---------- Registro ----------
// La huella queda en el lector (credencial "residente"): al marcar asistencia no hace falta decir quién es
function opcionesRegistro(rpID, { nombre, documento }) {
  return generateRegistrationOptions({
    rpName: 'GIRL FIT', rpID,
    userName: String(documento || 'clienta'), userDisplayName: String(nombre || 'Clienta'),
    attestationType: 'none',
    authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'required', userVerification: 'required' }
  });
}

// Verifica la respuesta del lector y devuelve la credencial lista para guardar
async function verificarRegistro({ respuesta, challenge, origin, rpID }) {
  if (!challenge) throw new AppError('Vuelve a pedir la huella: la solicitud anterior venció.');
  let v;
  try {
    v = await verifyRegistrationResponse({ response: respuesta, expectedChallenge: challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true });
  } catch (e) { throw new AppError('El lector no devolvió una huella válida.'); }
  if (!v.verified) throw new AppError('El lector no devolvió una huella válida.');
  const c = v.registrationInfo.credential;
  return { credential_id: c.id, public_key: Buffer.from(c.publicKey).toString('base64url'), counter: c.counter, transports: (c.transports || []).join(',') || null };
}

async function guardar(clienteId, cred, conn = pool) {
  await conn.query('INSERT INTO credenciales_huella_clientes (cliente_id, credential_id, public_key, counter, transports) VALUES (?, ?, ?, ?, ?)',
    [clienteId, cred.credential_id, cred.public_key, cred.counter, cred.transports]);
}

module.exports = { opcionesLogin, verificarLogin, opcionesRegistro, verificarRegistro, guardar };
