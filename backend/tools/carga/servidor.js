// =============================================
// GIRL FIT - Prueba de carga: servidor medido (proceso aparte)
// =============================================
// Levanta el mismo servidor que en producción sobre la base de PRUEBAS (girlfit_test, nunca girlfit_db),
// crea las clientas de prueba que falten y mide su saturación cada segundo: CPU, memoria, retraso del
// event loop, conexiones de MySQL en uso y en espera. Lo arranca tools/carga/prueba-carga.js.
const { monitorEventLoopDelay } = require('perf_hooks');
const { iniciar } = require('../../test/helpers/entorno');

const CLIENTAS = Number(process.env.CARGA_CLIENTAS) || 1000;

async function sembrar(pool) {
  const [[{ n }]] = await pool.query("SELECT COUNT(*) AS n FROM clientes WHERE nombre LIKE 'Carga %'");
  const faltan = CLIENTAS - n;
  if (faltan > 0) {
    // DNI de 8 dígitos que empiezan en 6 (no chocan con los de las pruebas, que empiezan en 7)
    const filas = Array.from({ length: faltan }, (_, i) => {
      const dni = String(60000000 + n + i);
      return [dni, `Carga ${dni}`, `carga${dni}@prueba.test`, `9${dni}`.slice(0, 9), 'Activo'];
    });
    for (let i = 0; i < filas.length; i += 500) {
      await pool.query('INSERT INTO clientes (documento, nombre, correo, telefono, estado) VALUES ?', [filas.slice(i, i + 500)]);
    }
    await pool.query(
      `INSERT INTO clientes_membresias (cliente_id, tipo, precio, fecha_inicio, fecha_vencimiento, estado)
       SELECT id, 'Membresía mensual', 100, CURDATE() - INTERVAL 5 DAY, CURDATE() + INTERVAL 25 DAY, 'Activa'
       FROM clientes c WHERE c.nombre LIKE 'Carga %' AND NOT EXISTS (SELECT 1 FROM clientes_membresias m WHERE m.cliente_id = c.id)`);
    await pool.query(
      `INSERT INTO pagos (cliente_id, concepto, monto, metodo_pago, estado)
       SELECT id, 'Membresía mensual', 100, 'Efectivo', 'Pagado' FROM clientes c
       WHERE c.nombre LIKE 'Carga %' AND NOT EXISTS (SELECT 1 FROM pagos p WHERE p.cliente_id = c.id)`);
  }
  const [ids] = await pool.query("SELECT id, documento FROM clientes WHERE nombre LIKE 'Carga %' ORDER BY id LIMIT ?", [CLIENTAS]);
  return ids;
}

(async () => {
  // Sin límites por IP: en la realidad cada usuario llega desde su propia IP; aquí todos salen de esta PC
  process.env.WEB_LIMITE_FALLOS = '1000000';
  const ctx = await iniciar();
  const clientas = await sembrar(ctx.pool);

  const lag = monitorEventLoopDelay({ resolution: 10 });
  lag.enable();
  let cpuAntes = process.cpuUsage(), tAntes = process.hrtime.bigint();
  const muestras = [];
  const intervalo = setInterval(async () => {
    const cpu = process.cpuUsage(cpuAntes), t = process.hrtime.bigint();
    const ms = Number(t - tAntes) / 1e6;
    cpuAntes = process.cpuUsage(); tAntes = t;
    const p = ctx.pool.pool;
    let threads = null;
    try { const [[f]] = await ctx.pool.query("SHOW GLOBAL STATUS LIKE 'Threads_connected'"); threads = Number(f.Value); } catch (e) { /* ocupado */ }
    muestras.push({
      cpu: ((cpu.user + cpu.system) / 1000) / ms * 100, // % de un núcleo
      rss: process.memoryUsage().rss / 1048576,
      lagP99: lag.percentile(99) / 1e6,
      enUso: p._allConnections.length - p._freeConnections.length,
      enEspera: p._connectionQueue.length,
      mysqlHilos: threads
    });
    lag.reset();
  }, 1000);

  process.on('message', async (m) => {
    if (m === 'reiniciar') muestras.length = 0;
    if (m === 'muestras') process.send({ muestras: muestras.slice() });
    if (m === 'salir') {
      clearInterval(intervalo);
      await ctx.cerrar().catch(() => {});
      process.exit(0);
    }
  });
  // Tokens de la app del celular para 100 clientas (como si tuvieran la app instalada)
  const tokens = [];
  for (const c of clientas.slice(0, 100)) {
    const r = await ctx.entrarMiCuenta(ctx.cliente(), c.documento, { app: true });
    if (r.datos && r.datos.token) tokens.push(r.datos.token);
  }
  process.send({ listo: true, base: ctx.base, clientas, tokens, limitePool: ctx.pool.pool.config.connectionLimit });
})().catch(e => { console.error(e); process.exit(1); });
