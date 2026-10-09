// =============================================
// GIRL FIT - Tareas periódicas del servidor
// =============================================
const { pool } = require('../config/db');

const UNA_HORA = 60 * 60 * 1000;

// El acceso ya se decide por fecha; esto mantiene el estado coherente para listados y reportes.
async function marcarMembresiasVencidas() {
  try {
    const [r] = await pool.execute(
      "UPDATE clientes_membresias SET estado = 'Vencida' WHERE estado = 'Activa' AND fecha_vencimiento < CURDATE()"
    );
    if (r.affectedRows > 0) console.log(`[tareas] ${r.affectedRows} membresía(s) marcadas como Vencida`);
  } catch (e) {
    console.error('[tareas] Error marcando membresías vencidas:', e.message);
  }
}

function iniciarTareas() {
  marcarMembresiasVencidas();
  const t = setInterval(marcarMembresiasVencidas, UNA_HORA);
  t.unref(); // no impide que el proceso termine
}

module.exports = { iniciarTareas, marcarMembresiasVencidas };
