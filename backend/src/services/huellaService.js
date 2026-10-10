// =============================================
// GIRL FIT - Asistencia con huella (WebAuthn)
// =============================================
// Verifica una credencial guardada en credenciales_huella_clientes. El registro de huellas desde
// Clientes es simulado (sin lector), por eso aquí solo existe la verificación.
const { pool } = require('../config/db');
const { generateAuthenticationOptions, verifyAuthenticationResponse } = require('@simplewebauthn/server');
const { AppError } = require('../utils/errores');

function base64urlABytes(texto) {
  const relleno = '='.repeat((4 - texto.length % 4) % 4);
  return Uint8Array.from(Buffer.from((texto + relleno).replace(/-/g, '+').replace(/_/g, '/'), 'base64'));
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
    authenticator: { credentialID: base64urlABytes(cred.credential_id), credentialPublicKey: base64urlABytes(cred.public_key), counter: cred.counter }
  });
  if (!verificacion.verified) throw new AppError('Fallo al verificar la huella');

  await pool.execute('UPDATE credenciales_huella_clientes SET counter = ? WHERE id = ?', [verificacion.authenticationInfo.newCounter, cred.id]);
  const [[cliente]] = await pool.execute(
    "SELECT nombre FROM clientes WHERE id = ? AND estado <> 'Eliminado' AND consentimiento_biometrico = 1", [cred.cliente_id]);
  if (!cliente) throw new AppError('Cliente no encontrado, eliminado o sin autorización biométrica', 404);
  return { cliente_id: cred.cliente_id, nombre: cliente.nombre };
}

module.exports = { opcionesLogin, verificarLogin };
