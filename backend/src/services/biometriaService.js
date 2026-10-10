// =============================================
// GIRL FIT - Patrones faciales y huellas de las clientas (desde el módulo Clientes)
// =============================================
// Registrar biometría exige consentimiento vigente (consentimientoService). La huella es simulada.
const { pool } = require('../config/db');
const consentimiento = require('./consentimientoService');
const galeria = require('./facial/galeria');
const { validarPatrones } = require('./facial/patrones');

async function agregarPatrones(clienteId, patrones) {
  const id = parseInt(clienteId, 10);
  const cliente = await consentimiento.exigirVigente(id);
  const { modelo } = await validarPatrones(patrones, id);
  for (const desc of patrones) {
    await pool.execute('INSERT INTO patrones_faciales (cliente_id, modelo, descriptor_json) VALUES (?, ?, ?)', [id, modelo, JSON.stringify(desc)]);
  }
  galeria.invalidar(); // ya puede ser reconocida en la asistencia en vivo
  return { cliente, cantidad: patrones.length };
}

async function borrarPatrones(clienteId) {
  const [r] = await pool.execute('DELETE FROM patrones_faciales WHERE cliente_id = ?', [clienteId]);
  galeria.invalidar();
  return r.affectedRows;
}

async function borrarHuellas(clienteId) {
  const [r] = await pool.execute('DELETE FROM credenciales_huella_clientes WHERE cliente_id = ?', [clienteId]);
  return r.affectedRows;
}

// Huella simulada (decisión del proyecto: no hay lector físico)
async function agregarHuellaSimulada(clienteId) {
  const cliente = await consentimiento.exigirVigente(clienteId);
  await pool.execute(
    'INSERT INTO credenciales_huella_clientes (cliente_id, credential_id, public_key, transports) VALUES (?, ?, ?, ?)',
    [clienteId, 'HUELLA_MANUAL_' + Date.now(), 'simulated_key_not_webauthn', 'usb']);
  return cliente;
}

module.exports = { agregarPatrones, borrarPatrones, borrarHuellas, agregarHuellaSimulada };
