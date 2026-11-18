// =============================================
// GIRL FIT - Patrones faciales y huellas de las clientas (desde el módulo Clientes)
// =============================================
// Registrar biometría exige consentimiento vigente (consentimientoService). La huella es simulada.
const { pool } = require('../config/db');
const consentimiento = require('./consentimientoService');
const galeria = require('./facial/galeria');
const { validarPatrones } = require('./facial/patrones');
const { aBinario } = require('./facial/descriptor');

async function agregarPatrones(clienteId, patrones) {
  const id = parseInt(clienteId, 10);
  const cliente = await consentimiento.exigirVigente(id);
  const { modelo } = await validarPatrones(patrones, id);
  for (const desc of patrones) {
    await pool.execute('INSERT INTO patrones_faciales (cliente_id, modelo, descriptor) VALUES (?, ?, ?)', [id, modelo, aBinario(desc)]);
  }
  galeria.invalidar(id); // ya puede ser reconocida en la asistencia en vivo
  return { cliente, cantidad: patrones.length };
}

async function borrarPatrones(clienteId) {
  const [r] = await pool.execute('DELETE FROM patrones_faciales WHERE cliente_id = ?', [clienteId]);
  galeria.invalidar(clienteId);
  return r.affectedRows;
}

async function borrarHuellas(clienteId) {
  const [r] = await pool.execute('DELETE FROM credenciales_huella_clientes WHERE cliente_id = ?', [clienteId]);
  return r.affectedRows;
}

module.exports = { agregarPatrones, borrarPatrones, borrarHuellas };
