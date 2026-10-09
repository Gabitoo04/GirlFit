// =============================================
// GIRL FIT - Avisos de vencimiento de membresía por correo
// =============================================
// Automático: X días antes de vencer (AVISO_VENCIMIENTO_DIAS, por defecto 3), una sola vez por membresía,
// solo si la clienta no renovó y tiene correo. Se envía en horario diurno (8:00 a 20:00).
// Manual: botón "Recordar" en Reportes (permite reenviar).
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');

const DIAS_ANTES = parseInt(process.env.AVISO_VENCIMIENTO_DIAS, 10) || 3;
const HORA_INICIO = 8, HORA_FIN = 20;

const correoConfigurado = () => !!(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD && process.env.GMAIL_USER !== 'tu_correo@gmail.com');

function enviarPorDefecto(datos) {
  return require('./emailService').enviarAvisoVencimiento(datos);
}

// Membresías que vencen en los próximos días, sin una renovación posterior ya pagada
const SQL_PENDIENTES = `
  SELECT cm.id AS membresia_id, cm.tipo, DATE_FORMAT(cm.fecha_vencimiento, '%Y-%m-%d') AS vence,
         DATEDIFF(cm.fecha_vencimiento, CURDATE()) AS dias_restantes, c.id AS cliente_id, c.nombre, c.correo
    FROM clientes_membresias cm
    JOIN clientes c ON c.id = cm.cliente_id
   WHERE cm.estado = 'Activa' AND c.estado = 'Activo'
     AND cm.fecha_vencimiento BETWEEN CURDATE() AND CURDATE() + INTERVAL ? DAY
     AND NOT EXISTS (SELECT 1 FROM clientes_membresias sig
                      WHERE sig.cliente_id = cm.cliente_id AND sig.estado = 'Activa' AND sig.fecha_inicio > cm.fecha_vencimiento)`;

async function registrarAviso(m, resultado, detalle, manual, usuarioId) {
  await pool.execute(
    'INSERT INTO avisos_vencimiento (membresia_id, correo, resultado, detalle, manual, enviado_por) VALUES (?, ?, ?, ?, ?, ?)',
    [m.membresia_id, m.correo, resultado, detalle ? String(detalle).slice(0, 255) : null, manual ? 1 : 0, usuarioId || null]
  );
}

async function enviarUno(m, { enviar = enviarPorDefecto, manual = false, usuarioId = null } = {}) {
  try {
    const ok = await enviar({ nombre: m.nombre, correo: m.correo, tipo: m.tipo, vence: m.vence, diasRestantes: m.dias_restantes });
    await registrarAviso(m, ok ? 'Enviado' : 'Error', ok ? null : 'El servidor de correo rechazó el envío', manual, usuarioId);
    return ok;
  } catch (e) {
    await registrarAviso(m, 'Error', e.message, manual, usuarioId);
    return false;
  }
}

// opciones.enviar y opciones.ahora permiten probarlo sin mandar correos reales
async function procesarAvisosAutomaticos({ enviar, ahora = new Date(), forzar = false } = {}) {
  // AVISOS_AUTOMATICOS=false en el .env los apaga (útil mientras se prueba con correos reales)
  const apagados = String(process.env.AVISOS_AUTOMATICOS || '').toLowerCase() === 'false';
  if (!forzar && (apagados || !correoConfigurado() || ahora.getHours() < HORA_INICIO || ahora.getHours() >= HORA_FIN)) return { enviados: 0, errores: 0 };
  let enviados = 0, errores = 0;
  try {
    const [pendientes] = await pool.query(
      `${SQL_PENDIENTES} AND c.correo IS NOT NULL AND c.correo <> ''
         AND NOT EXISTS (SELECT 1 FROM avisos_vencimiento a WHERE a.membresia_id = cm.id AND a.manual = 0)`,
      [DIAS_ANTES]
    );
    for (const m of pendientes) (await enviarUno(m, { enviar })) ? enviados++ : errores++;
    if (enviados || errores) console.log(`[avisos] Recordatorios de vencimiento: ${enviados} enviados, ${errores} con error`);
  } catch (e) {
    console.error('[avisos] Error procesando avisos de vencimiento:', e.message);
  }
  return { enviados, errores };
}

async function enviarRecordatorioManual(membresiaId, usuarioId, { enviar } = {}) {
  if (!enviar && !correoConfigurado()) throw new AppError('El correo no está configurado en el servidor (GMAIL_USER / GMAIL_APP_PASSWORD).');
  const [[m]] = await pool.query(
    `SELECT cm.id AS membresia_id, cm.tipo, DATE_FORMAT(cm.fecha_vencimiento, '%Y-%m-%d') AS vence,
            DATEDIFF(cm.fecha_vencimiento, CURDATE()) AS dias_restantes, c.nombre, c.correo
       FROM clientes_membresias cm JOIN clientes c ON c.id = cm.cliente_id WHERE cm.id = ?`, [membresiaId]);
  if (!m) throw new AppError('Membresía no encontrada.', 404);
  if (!m.correo) throw new AppError('La clienta no tiene correo registrado.');
  const ok = await enviarUno(m, { enviar, manual: true, usuarioId });
  if (!ok) throw new AppError('No se pudo enviar el correo. Revisa la configuración de correo.', 502);
  return m;
}

module.exports = { procesarAvisosAutomaticos, enviarRecordatorioManual, SQL_PENDIENTES, DIAS_ANTES };
