// =============================================
// GIRL FIT - Asistencia con huella (WebAuthn)
// =============================================
// Registro y verificación de huellas con el lector del equipo (Windows Hello u otro lector compatible con
// WebAuthn). El navegador nunca ve la huella: el lector la compara y firma; aquí se guarda solo la llave pública.
// Con el lector de una laptop sirve como prueba (ese lector solo reconoce los dedos registrados en Windows);
// para todas las clientas se usará un lector USB.
const { marca } = require('../utils/marca');
const { pool } = require('../config/db');
const { generateAuthenticationOptions, verifyAuthenticationResponse, generateRegistrationOptions, verifyRegistrationResponse } = require('@simplewebauthn/server');
const { AppError } = require('../utils/errores');

function base64urlABytes(texto) {
  return Uint8Array.from(Buffer.from(texto, 'base64url'));
}

function opcionesLogin(rpID) {
  return generateAuthenticationOptions({ rpID, userVerification: 'preferred' });
}

// La misma persona puede ser clienta y trabajadora (se reconoce por el DNI): su huella se registra UNA vez,
// en cualquiera de las dos tablas, y sirve para las dos cosas.
const clientaPorDni = async (dni) => dni ? (await pool.execute(
  "SELECT id, nombre FROM clientes WHERE documento = ? AND estado <> 'Eliminado' LIMIT 1", [dni]))[0][0] || null : null;
const trabajadoraPorDni = async (dni) => dni ? (await pool.execute(
  "SELECT id, nombre FROM usuarios WHERE dni = ? AND estado = 'Activo' LIMIT 1", [dni]))[0][0] || null : null;

// ¿Ya tiene huella del "otro lado"? (antes de registrar otra: dos huellas del mismo dedo confundirían al lector)
async function huellaDelOtroLado({ clienteDni = null, usuarioDni = null }) {
  if (clienteDni) {
    const [[r]] = await pool.execute(
      "SELECT COUNT(*) AS n FROM credenciales_huella_personal h JOIN usuarios u ON u.id = h.usuario_id WHERE u.dni = ? AND u.estado <> 'Eliminado'", [clienteDni]);
    return r.n > 0;
  }
  if (usuarioDni) {
    const [[r]] = await pool.execute(
      "SELECT COUNT(*) AS n FROM credenciales_huella_clientes h JOIN clientes c ON c.id = h.cliente_id WHERE c.documento = ? AND c.estado <> 'Eliminado' AND c.consentimiento_biometrico = 1", [usuarioDni]);
    return r.n > 0;
  }
  return false;
}

async function comprobar(tabla, cred, { respuesta, challenge, origin, rpID }) {
  const verificacion = await verifyAuthenticationResponse({
    response: respuesta, expectedChallenge: challenge, expectedOrigin: origin, expectedRPID: rpID,
    credential: { id: cred.credential_id, publicKey: base64urlABytes(cred.public_key), counter: cred.counter }
  });
  if (!verificacion.verified) throw new AppError('Fallo al verificar la huella');
  await pool.execute(`UPDATE ${tabla} SET counter = ? WHERE id = ?`, [verificacion.authenticationInfo.newCounter, cred.id]);
}

// Devuelve a quién es la huella: { cliente_id, usuario_id, nombre } (cualquiera de los dos ids puede ser null).
// Lanza error si la huella no es válida o no hay autorización vigente.
async function verificarLogin(datos) {
  const { respuesta, challenge } = datos;
  if (!challenge) throw new AppError('Challenge no encontrado');
  const id = respuesta && typeof respuesta.id === 'string' ? respuesta.id : '';
  if (!id) throw new AppError('El lector no devolvió una huella válida.', 400);

  const [[deClienta]] = await pool.execute('SELECT * FROM credenciales_huella_clientes WHERE credential_id = ? AND cliente_id IS NOT NULL', [id]);
  if (deClienta) {
    await comprobar('credenciales_huella_clientes', deClienta, datos);
    const [[cliente]] = await pool.execute(
      "SELECT nombre, documento FROM clientes WHERE id = ? AND estado <> 'Eliminado' AND consentimiento_biometrico = 1", [deClienta.cliente_id]);
    if (!cliente) throw new AppError('Cliente no encontrado, eliminado o sin autorización biométrica', 404);
    const trabajadora = await trabajadoraPorDni(cliente.documento);
    return { cliente_id: deClienta.cliente_id, usuario_id: trabajadora ? trabajadora.id : null, nombre: cliente.nombre };
  }

  const [[dePersonal]] = await pool.execute('SELECT * FROM credenciales_huella_personal WHERE credential_id = ?', [id]);
  if (!dePersonal) throw new AppError('Credencial no registrada en el sistema', 404);
  await comprobar('credenciales_huella_personal', dePersonal, datos);
  const [[u]] = await pool.execute(
    "SELECT nombre, dni FROM usuarios WHERE id = ? AND estado = 'Activo' AND huella_autorizada_en IS NOT NULL", [dePersonal.usuario_id]);
  if (!u) throw new AppError('Trabajador no encontrado, inactivo o sin autorización para usar su huella', 404);
  const clienta = await clientaPorDni(u.dni);
  return { cliente_id: clienta ? clienta.id : null, usuario_id: dePersonal.usuario_id, nombre: u.nombre };
}

// ---------- Registro ----------
// La huella queda en el lector (credencial "residente"): al marcar asistencia no hace falta decir quién es
function opcionesRegistro(rpID, { nombre, documento }) {
  return generateRegistrationOptions({
    rpName: marca(), rpID,
    userName: String(documento || 'persona'), userDisplayName: String(nombre || 'Persona'),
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

async function guardarPersonal(usuarioId, cred) {
  await pool.query('INSERT INTO credenciales_huella_personal (usuario_id, credential_id, public_key, counter, transports) VALUES (?, ?, ?, ?, ?)',
    [usuarioId, cred.credential_id, cred.public_key, cred.counter, cred.transports]);
}

module.exports = { opcionesLogin, verificarLogin, opcionesRegistro, verificarRegistro, guardar, guardarPersonal, huellaDelOtroLado };
