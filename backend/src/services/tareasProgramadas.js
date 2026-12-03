// =============================================
// GIRL FIT - Tareas periódicas del servidor (al arrancar y cada hora)
// =============================================
const { pool } = require('../config/db');

const UNA_HORA = 60 * 60 * 1000;
// Todo lo que el sistema hace solo queda en la bitácora como "Sistema (automático)" (Auditoría → Automático)
const anotar = (descripcion, modulo) => require('./bitacoraService').sistema('AUTOMATICO', descripcion, { modulo }).catch(() => {});

async function ejecutar(nombre, sql, modulo) {
  try {
    const [r] = await pool.execute(sql);
    if (r.affectedRows > 0) { console.log(`[tareas] ${nombre}: ${r.affectedRows}`); await anotar(`${nombre}: ${r.affectedRows}`, modulo); }
    return r.affectedRows;
  } catch (e) {
    console.error(`[tareas] Error en "${nombre}":`, e.message);
    return 0;
  }
}

// El acceso ya se decide por fecha; esto mantiene el estado coherente para listados y reportes.
const marcarMembresiasVencidas = () => ejecutar('Membresías marcadas como Vencida (pasó su fecha)',
  "UPDATE clientes_membresias SET estado = 'Vencida' WHERE estado = 'Activa' AND fecha_vencimiento < CURDATE()", 'membresias');

const cerrarCongelamientosTerminados = () => ejecutar('Congelamientos terminados (llegó su fecha final)',
  "UPDATE congelamientos SET estado = 'Terminado' WHERE estado = 'Activo' AND hasta < CURDATE()", 'membresias');

// Códigos de recuperación de un solo uso: no tiene sentido guardarlos usados o vencidos
const limpiarCodigosRecuperacion = () => ejecutar('Códigos de recuperación de contraseña vencidos borrados',
  'DELETE FROM codigos_recuperacion WHERE (usado = 1 OR expira_en < NOW()) AND creado_en < NOW() - INTERVAL 7 DAY', 'auth');

// Códigos de verificación de correo vencidos (más de 2 días)
const limpiarVerificacionesCorreo = () => ejecutar('Códigos de verificación de correo vencidos borrados',
  'DELETE FROM verificaciones_correo WHERE creado_en < NOW() - INTERVAL 2 DAY', 'web');

// "Mantener mi sesión" de Mi cuenta: dispositivos cuyo plazo de 30 días ya venció
const limpiarDispositivosMiCuenta = () => ejecutar('Sesiones guardadas de Mi cuenta vencidas cerradas',
  'DELETE FROM mi_cuenta_dispositivos WHERE vence_en < NOW()', 'mi_cuenta');

// Pedidos web pagados que no se recogen en 3 días: un recordatorio por correo (una sola vez)
const DIAS_RECORDATORIO_PEDIDO = 3;
async function recordarPedidosSinRecoger() {
  if (String(process.env.AVISOS_AUTOMATICOS || 'true').toLowerCase() === 'false') return 0;
  try {
    const [pendientes] = await pool.query(
      `SELECT v.id, p.comprobante, c.nombre, c.correo, DATEDIFF(NOW(), v.fecha_venta) AS dias,
              (SELECT GROUP_CONCAT(CONCAT(d.cantidad, ' × ', pr.nombre) SEPARATOR ', ') FROM ventas_detalle d JOIN productos pr ON pr.id = d.producto_id WHERE d.venta_id = v.id) AS productos
       FROM ventas v JOIN pagos p ON p.id = v.pago_id JOIN clientes c ON c.id = v.cliente_id
       WHERE v.entrega = 'Por recoger' AND p.estado = 'Pagado' AND v.recordatorio_en IS NULL
         AND c.correo IS NOT NULL AND v.fecha_venta <= NOW() - INTERVAL ? DAY`, [DIAS_RECORDATORIO_PEDIDO]);
    let enviados = 0;
    for (const p of pendientes) {
      if (await require('./correosService').recordatorioPedido(p)) {
        await pool.query('UPDATE ventas SET recordatorio_en = NOW() WHERE id = ?', [p.id]);
        enviados++;
      }
    }
    if (enviados) { console.log(`[tareas] recordatorios de pedidos sin recoger: ${enviados}`); await anotar(`Correos de recordatorio por pedidos sin recoger: ${enviados}`, 'ventas'); }
    return enviados;
  } catch (e) {
    console.error('[tareas] Error en recordatorios de pedidos:', e.message);
    return 0;
  }
}

// Una tarea que falla queda en el registro y no impide que corran las siguientes de esa hora
async function seguro(nombre, tarea) {
  try { return await tarea(); } catch (e) { console.error(`[tareas] Error en "${nombre}":`, e.message); return null; }
}

async function cadaHora() {
  const borrados = await seguro('borrar registros antiguos', () => require('../utils/registroErrores').limpiarRegistrosAntiguos());
  if (borrados) { console.log(`[tareas] registros de errores antiguos eliminados: ${borrados}`); await anotar(`Archivos de registro de errores antiguos borrados: ${borrados}`, 'configuracion'); }
  await marcarMembresiasVencidas();
  await cerrarCongelamientosTerminados();
  await limpiarCodigosRecuperacion();
  await limpiarVerificacionesCorreo();
  await limpiarDispositivosMiCuenta();
  // Cuentas que pidieron eliminarse hace 30 días o más: se borran sus datos personales (perfilClientaService)
  // DNI consultados hace 30 días que no quedaron como clienta, apoderado ni repartidor (pueden ser de menores)
  const dniSinUso = await require('./consultaDniService').borrarConsultasSinUso().catch(e => { console.error('[tareas] Error al borrar DNI consultados sin uso:', e.message); return 0; });
  if (dniSinUso) await anotar(`Nombres de DNI consultados hace más de 30 días sin inscribirse borrados: ${dniSinUso}`, 'clientes');
  await require('./perfilClientaService').borrarVencidas().catch(e => console.error('[tareas] Error al borrar cuentas eliminadas:', e.message));
  const avisos = await require('./avisosService').procesarAvisosAutomaticos().catch(() => null);
  if (avisos && (avisos.enviados || avisos.errores)) await anotar(`Correos de aviso de vencimiento de membresía: ${avisos.enviados} enviados${avisos.errores ? `, ${avisos.errores} con error` : ''}`, 'membresias');
  const pushVence = await require('./avisosService').procesarPushVencimiento().catch(() => 0);
  if (pushVence) await anotar(`Notificaciones en la app de membresía por vencer: ${pushVence}`, 'membresias');
  await seguro('socias que dejaron de venir', () => require('./notificacionesService').sociasSinVenir(require('../utils/constantes').fechaLocal())); // campana
  await recordarPedidosSinRecoger();
  // Pase de invitada: al día siguiente de su visita, el correo con el descuento para inscribirse
  const ofertas = await require('./pasesService').enviarOfertas().catch(e => { console.error('[tareas] Error en ofertas de invitadas:', e.message); return 0; });
  if (ofertas) await anotar(`Correos de oferta a invitadas que vinieron ayer: ${ofertas}`, 'comunidad');
  await seguro('stock bajo', () => require('./stockService').revisar()); // por si cambió fuera de una venta
  await seguro('membresías por vencer', () => require('./notificacionesService').porVencer(require('../utils/constantes').fechaLocal())); // campana: hoy o mañana
  await seguro('rutinas por renovar', () => require('./notificacionesService').rutinasPorRenovar(require('../utils/constantes').fechaLocal()));
}

// Pagos en línea en revisión: respaldo del aviso de Mercado Pago (que necesita una URL pública con HTTPS)
const DIEZ_MINUTOS = 10 * 60 * 1000;
async function revisarPagosPendientes() {
  try {
    const n = await require('./pagosPendientesService').revisarPendientes();
    if (n) await anotar(`Pagos en línea que estaban en revisión resueltos con la pasarela: ${n}`, 'pagos');
    return n;
  } catch (e) { console.error('[tareas] Error al revisar pagos pendientes:', e.message); return 0; }
}

function iniciarTareas() {
  cadaHora();
  revisarPagosPendientes();
  setInterval(cadaHora, UNA_HORA).unref(); // no impide que el proceso termine
  setInterval(revisarPagosPendientes, DIEZ_MINUTOS).unref();
  // Boletas y notas de crédito electrónicas (solo si FACTURACION_MODO no es "desactivado")
  const facturar = () => require('./facturacion').procesar();
  facturar();
  setInterval(facturar, DIEZ_MINUTOS).unref();
  // Salida automática de las clientas a las 3 horas de su ingreso (asistenciaService)
  const salidas = (opciones) => require('./asistenciaService').cerrarSalidasAutomaticas(opciones)
    .then(n => (n ? anotar(`Salida marcada sola a ${n} clienta(s) (pasaron 3 horas desde su ingreso)`, 'asistencias') : null))
    .catch(e => console.error('[tareas] Error en la salida automática:', e.message));
  salidas({ todas: true }); // al arrancar, también las de días en que el servidor estuvo apagado
  setInterval(() => salidas(), 5 * 60 * 1000).unref();
}

module.exports = { iniciarTareas, recordarPedidosSinRecoger };
