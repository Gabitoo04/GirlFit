// =============================================
// GIRL FIT - La cámara aprende con el uso
// =============================================
// Además de los patrones del registro, guarda hasta MAX_APRENDIDOS patrones "aprendidos" de la cámara de la
// entrada (con su luz, ángulo y distancia reales), así el parecido sube con las visitas. Solo aprende cuando está
// muy segura: la persona ya fue confirmada (2 de 3 intentos), se parece lo suficiente y se diferencia claramente
// de cualquier otra (con los rostros registrados, personas distintas no pasan de 0.38 de parecido).
// Como máximo un patrón por persona al día; el aprendido más antiguo se reemplaza (la BD no crece).
// Los del registro nunca se tocan. Borrar los datos biométricos de una clienta borra también estos.
const { pool } = require('../../config/db');
const galeria = require('./galeria');
const { nombreModelo } = require('./index');
const { aBinario } = require('./descriptor');

const MAX_APRENDIDOS = 5;
const PARECIDO_MINIMO = 0.45;
const MARGEN_MINIMO = 0.20; // frente a la segunda persona más parecida

const aprendidoHoy = new Map(); // cliente_id -> 'AAAA-MM-DD' (evita consultar la BD en cada cuadro)
const hoy = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' });

function conviene({ similitud, margen }) {
  return similitud >= PARECIDO_MINIMO && margen >= MARGEN_MINIMO;
}

// Nunca lanza error: no debe frenar la cámara. Devuelve true si guardó un patrón.
async function aprender(clienteId, descriptor, { similitud, margen }) {
  if (!conviene({ similitud, margen }) || aprendidoHoy.get(clienteId) === hoy()) return false;
  // Al cambiar el día se olvidan los de ayer: el mapa solo guarda a quienes aprendió hoy
  for (const [id, dia] of aprendidoHoy) if (dia !== hoy()) aprendidoHoy.delete(id);
  aprendidoHoy.set(clienteId, hoy());
  try {
    const modelo = nombreModelo();
    const [[{ n }]] = await pool.query(
      "SELECT COUNT(*) AS n FROM patrones_faciales WHERE cliente_id = ? AND origen = 'aprendido' AND DATE(fecha_registro) = CURDATE()", [clienteId]);
    if (n) return false; // ya aprendió hoy (p. ej., antes de reiniciar el servidor)
    // Solo si SIGUE activa y con consentimiento, revisado en la misma operación: si justo se revoca, MySQL espera a
    // que termine la revocación (consentimientoService.revocar bloquea a la clienta) y no guarda nada
    const [nuevo] = await pool.query(
      `INSERT INTO patrones_faciales (cliente_id, modelo, origen, descriptor)
       SELECT id, ?, 'aprendido', ? FROM clientes WHERE id = ? AND estado = 'Activo' AND consentimiento_biometrico = 1 LOCK IN SHARE MODE`,
      [modelo, aBinario(descriptor), clienteId]);
    if (nuevo.affectedRows !== 1) return false;
    // Se quedan solo los MAX_APRENDIDOS más recientes
    const [viejos] = await pool.query(
      "SELECT id FROM patrones_faciales WHERE cliente_id = ? AND origen = 'aprendido' ORDER BY fecha_registro DESC, id DESC LIMIT 1000 OFFSET ?",
      [clienteId, MAX_APRENDIDOS]);
    if (viejos.length) await pool.query('DELETE FROM patrones_faciales WHERE id IN (?)', [viejos.map(v => v.id)]);
    galeria.invalidar(clienteId);
    return true;
  } catch (e) {
    console.error('[aprendizaje facial]', e.message);
    return false;
  }
}

module.exports = { aprender, conviene, MAX_APRENDIDOS, PARECIDO_MINIMO, MARGEN_MINIMO };
