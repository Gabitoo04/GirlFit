// =============================================
// GIRL FIT - Tareas periódicas del servidor (al arrancar y cada hora)
// =============================================
const { pool } = require('../config/db');

const UNA_HORA = 60 * 60 * 1000;

async function ejecutar(nombre, sql) {
  try {
    const [r] = await pool.execute(sql);
    if (r.affectedRows > 0) console.log(`[tareas] ${nombre}: ${r.affectedRows}`);
    return r.affectedRows;
  } catch (e) {
    console.error(`[tareas] Error en "${nombre}":`, e.message);
    return 0;
  }
}

// El acceso ya se decide por fecha; esto mantiene el estado coherente para listados y reportes.
const marcarMembresiasVencidas = () => ejecutar('membresías marcadas como Vencida',
  "UPDATE clientes_membresias SET estado = 'Vencida' WHERE estado = 'Activa' AND fecha_vencimiento < CURDATE()");

const cerrarCongelamientosTerminados = () => ejecutar('congelamientos terminados',
  "UPDATE congelamientos SET estado = 'Terminado' WHERE estado = 'Activo' AND hasta < CURDATE()");

// Códigos de recuperación de un solo uso: no tiene sentido guardarlos usados o vencidos
const limpiarCodigosRecuperacion = () => ejecutar('códigos de recuperación antiguos eliminados',
  'DELETE FROM codigos_recuperacion WHERE (usado = 1 OR expira_en < NOW()) AND creado_en < NOW() - INTERVAL 7 DAY');

async function cadaHora() {
  await marcarMembresiasVencidas();
  await cerrarCongelamientosTerminados();
  await limpiarCodigosRecuperacion();
  await require('./avisosService').procesarAvisosAutomaticos();
}

function iniciarTareas() {
  cadaHora();
  const t = setInterval(cadaHora, UNA_HORA);
  t.unref(); // no impide que el proceso termine
}

module.exports = { iniciarTareas, marcarMembresiasVencidas, cerrarCongelamientosTerminados, limpiarCodigosRecuperacion };
