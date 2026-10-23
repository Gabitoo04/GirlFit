// =============================================
// GIRL FIT - Prueba de carga (npm run carga)
// =============================================
// Simula usuarios a la vez contra el servidor real, sobre la base de PRUEBAS con 1000 clientas:
//   - clientes en la web y en la app (aforo, membresías, espacios, su cuenta),
//   - personal en el panel (buscar clientas, asistencias de hoy, pagos, membresías, dashboard, marcar asistencia).
// Etapas de 100, 500 y 1000 usuarios simultáneos (CARGA_ETAPAS="100,500,1000", CARGA_SEGUNDOS=30).
// Mide latencia (promedio, p95, p99), throughput, tasa de errores, disponibilidad y saturación del servidor.
// Deja el informe en tools/carga/resultados/ (no se sube a GitHub).
const path = require('path');
const fs = require('fs');
const { fork } = require('child_process');
const autocannon = require('autocannon');

const ETAPAS = String(process.env.CARGA_ETAPAS || '100,500,1000').split(',').map(Number);
const SEGUNDOS = Number(process.env.CARGA_SEGUNDOS) || 30;
const azar = (lista) => lista[Math.floor(Math.random() * lista.length)];

function percentil(ordenados, p) {
  if (!ordenados.length) return 0;
  return ordenados[Math.min(ordenados.length - 1, Math.ceil(p / 100 * ordenados.length) - 1)];
}

async function main() {
  const servidor = fork(path.join(__dirname, 'servidor.js'), [], { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  const pedir = (msg) => new Promise(res => { servidor.once('message', res); servidor.send(msg); });
  const info = await new Promise((res, rej) => {
    servidor.once('message', res);
    servidor.once('exit', (c) => rej(new Error(`El servidor de prueba se cerró (código ${c})`)));
  });
  const { base, clientas, tokens } = info;
  console.log(`Servidor de prueba listo (${clientas.length} clientas, ${tokens.length} con la app, pool MySQL de ${info.limitePool} conexiones)\n`);

  // Sesión del personal (admin) para el panel
  const login = await fetch(base + '/api/login', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ correo: 'admin@girlfit.test', password: 'Admin12345' })
  });
  const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
  if (login.status !== 200 || !cookie) throw new Error('No se pudo iniciar sesión en el panel de prueba');

  const panel = { cookie };
  // Mezcla de lo que hace la gente (cada usuario simulado recorre esta lista en orden y vuelve a empezar)
  const PETICIONES = [
    { nombre: 'Web: aforo en vivo', path: '/api/publico/aforo' },
    { nombre: 'Web: membresías', path: '/api/publico/planes' },
    { nombre: 'Web: espacios', path: '/api/publico/espacios' },
    { nombre: 'Web: página de inicio', path: '/paginaweb/pages/index.html' },
    { nombre: 'App: mi cuenta', path: '/api/publico/mi-cuenta', app: true },
    { nombre: 'Panel: clientes (página 1)', path: '/api/clientes?pagina=1&por_pagina=10', headers: panel },
    { nombre: 'Panel: buscar clienta por DNI', buscar: true, headers: panel },
    { nombre: 'Panel: asistencias de hoy', path: '/api/asistencias/hoy', headers: panel },
    { nombre: 'Panel: pagos (página 1)', path: '/api/pagos?pagina=1&por_pagina=10', headers: panel },
    { nombre: 'Panel: membresías (página 1)', path: '/api/membresias?pagina=1&por_pagina=10', headers: panel },
    { nombre: 'Panel: dashboard', path: '/api/dashboard/stats', headers: panel },
    { nombre: 'Panel: marcar asistencia', path: '/api/asistencias/registrar', marcar: true, headers: panel }
  ];
  const requests = PETICIONES.map(p => ({
    method: p.marcar ? 'POST' : 'GET',
    path: p.path || '/',
    headers: { ...(p.headers ? { cookie: p.headers.cookie } : {}), ...(p.marcar ? { 'content-type': 'application/json' } : {}) },
    setupRequest: (req) => {
      if (p.app) req.headers = { ...req.headers, authorization: `Bearer ${azar(tokens)}` };
      if (p.buscar) req.path = `/api/clientes?pagina=1&por_pagina=10&activos=1&q=${azar(clientas).documento.slice(0, 5)}`;
      if (p.marcar) req.body = JSON.stringify({ cliente_id: azar(clientas).id, metodo: 'Manual' });
      return req;
    }
  }));

  const resultados = [];
  for (const conexiones of ETAPAS) {
    servidor.send('reiniciar');
    const tiempos = [];
    const codigos = {};
    let errores = 0, caidas = 0, total = 0;
    process.stdout.write(`▶ ${conexiones} usuarios simultáneos durante ${SEGUNDOS} s… `);
    const inst = autocannon({ url: base, connections: conexiones, duration: SEGUNDOS, timeout: 10, requests });
    inst.on('response', (client, statusCode, resBytes, responseTime) => {
      total++;
      tiempos.push(responseTime);
      codigos[statusCode] = (codigos[statusCode] || 0) + 1;
      // 409 = "ya registró su asistencia hoy" (regla del negocio al repetir clientas), no es una falla
      if (statusCode >= 400 && statusCode !== 409) errores++;
      if (statusCode >= 500) caidas++;
    });
    const r = await inst;
    const muestras = (await pedir('muestras')).muestras;
    tiempos.sort((a, b) => a - b);
    const timeouts = r.timeouts + r.errors;
    const todas = total + timeouts;
    const prom = tiempos.reduce((a, b) => a + b, 0) / (tiempos.length || 1);
    const max = (k) => Math.max(0, ...muestras.map(m => m[k] ?? 0));
    const media = (k) => muestras.length ? muestras.reduce((a, m) => a + (m[k] ?? 0), 0) / muestras.length : 0;
    const fila = {
      usuarios: conexiones,
      peticiones: todas,
      promedio_ms: +prom.toFixed(1),
      p95_ms: +percentil(tiempos, 95).toFixed(1),
      p99_ms: +percentil(tiempos, 99).toFixed(1),
      max_ms: +(tiempos[tiempos.length - 1] || 0).toFixed(1),
      throughput_rps: +(todas / SEGUNDOS).toFixed(0),
      throughput_mb_s: +(r.throughput.average / 1048576).toFixed(2),
      tasa_errores_pct: +(((errores + timeouts) / (todas || 1)) * 100).toFixed(2),
      disponibilidad_pct: +((1 - (caidas + timeouts) / (todas || 1)) * 100).toFixed(2),
      sin_respuesta: timeouts,
      codigos: JSON.stringify(codigos),
      cpu_prom_pct: +media('cpu').toFixed(0), cpu_max_pct: +max('cpu').toFixed(0),
      ram_max_mb: +max('rss').toFixed(0),
      event_loop_p99_ms: +max('lagP99').toFixed(0),
      mysql_en_uso_max: max('enUso'), mysql_en_espera_max: max('enEspera'), mysql_hilos_max: max('mysqlHilos')
    };
    resultados.push(fila);
    console.log(`listo: ${fila.throughput_rps} pet/s · promedio ${fila.promedio_ms} ms · p95 ${fila.p95_ms} ms · p99 ${fila.p99_ms} ms · errores ${fila.tasa_errores_pct} %`);
    await new Promise(res => setTimeout(res, 3000)); // respiro entre etapas
  }

  servidor.send('salir');
  const dir = path.join(__dirname, 'resultados');
  fs.mkdirSync(dir, { recursive: true });
  const archivo = path.join(dir, `carga-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`);
  fs.writeFileSync(archivo, JSON.stringify({ fecha: new Date().toISOString(), segundos: SEGUNDOS, cpu: require('os').cpus()[0].model.trim(), nucleos: require('os').cpus().length, peticiones: PETICIONES.map(p => p.nombre), resultados }, null, 2));
  console.log('\nResultados:');
  console.table(resultados);
  console.log(`Informe: ${archivo}`);
}

main().catch(e => { console.error(e); process.exit(1); });
