// Fase 7: congelamiento, avisos de vencimiento, reportes y cierre de caja.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
// Número de operación del comprobante de Yape/Plin (obligatorio en recepción y distinto en cada pago)
const op = () => String(Math.floor(1e7 + Math.random() * 9e7));
const { iniciar, CREDENCIALES } = require('./helpers/entorno');

let ctx, admin, plan;
const fecha = async (sql, params = []) => (await ctx.pool.query(`SELECT DATE_FORMAT(${sql}, '%Y-%m-%d') f`, params))[0][0].f;

before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  [[plan]] = await ctx.pool.query("SELECT id FROM membresias WHERE estado = 'Activo' AND duracion_dias = 30 LIMIT 1");
});
after(() => ctx.cerrar());

async function membresiaDe(clienteId) {
  const [[m]] = await ctx.pool.query("SELECT id, DATE_FORMAT(fecha_vencimiento, '%Y-%m-%d') vence, DATE_FORMAT(fecha_inicio, '%Y-%m-%d') inicio FROM clientes_membresias WHERE cliente_id = ? ORDER BY id LIMIT 1", [clienteId]);
  return m;
}

// Membresía que se puede congelar (la de 6 meses: hasta 30 días). La mensual de las pruebas no se congela.
async function congelable(clienteId) {
  await ctx.pool.query(
    "UPDATE clientes_membresias SET tipo = 'Membresía por 6 meses', catalogo_id = (SELECT id FROM membresias WHERE nombre = 'Membresía por 6 meses') WHERE cliente_id = ?", [clienteId]);
  return membresiaDe(clienteId);
}

describe('Congelamiento', () => {
  it('congelar corre el vencimiento y bloquea la asistencia', async () => {
    const c = await ctx.crearClienta({ conMembresia: true, dias: 20 });
    const m = await congelable(c.id);
    const r = await admin.post(`/api/membresias/${m.id}/congelar`, { dias: 10, motivo: 'Viaje' });
    assert.equal(r.status, 201, JSON.stringify(r.datos));
    assert.equal((await congelable(c.id)).vence, await fecha('? + INTERVAL 10 DAY', [m.vence]));
    const a = await admin.post('/api/asistencias/registrar', { cliente_id: c.id, metodo: 'Manual' });
    assert.equal(a.status, 403);
    assert.match(a.datos.error, /congelada/);
  });

  it('también corre las renovaciones ya pagadas que vienen después', async () => {
    const c = await ctx.crearClienta({ conMembresia: true, dias: 5 });
    const m = await congelable(c.id);
    const ren = await admin.post('/api/membresias/renovar', { cliente_id: c.id, plan_id: plan.id, metodo_pago: 'Yape', operacion: op() });
    const [[antes]] = await ctx.pool.query("SELECT DATE_FORMAT(fecha_inicio, '%Y-%m-%d') i FROM clientes_membresias WHERE id = ?", [ren.datos.membresia_id]);
    await admin.post(`/api/membresias/${m.id}/congelar`, { dias: 7, motivo: 'Lesión' });
    const [[despues]] = await ctx.pool.query("SELECT DATE_FORMAT(fecha_inicio, '%Y-%m-%d') i FROM clientes_membresias WHERE id = ?", [ren.datos.membresia_id]);
    assert.equal(despues.i, await fecha('? + INTERVAL 7 DAY', [antes.i]), 'la renovación siguiente no debe solaparse');
  });

  it('terminar antes devuelve los días no usados y vuelve a permitir el ingreso', async () => {
    const c = await ctx.crearClienta({ conMembresia: true, dias: 20 });
    const m = await congelable(c.id);
    const g = await admin.post(`/api/membresias/${m.id}/congelar`, { dias: 10, motivo: 'Viaje corto' });
    const t = await admin.post(`/api/membresias/congelamientos/${g.datos.id}/terminar`);
    assert.equal(t.status, 200, JSON.stringify(t.datos));
    assert.equal(t.datos.diasDevueltos, 10, 'termina el mismo día: se devuelven los 10');
    assert.equal((await congelable(c.id)).vence, m.vence);
    assert.equal((await admin.post('/api/asistencias/registrar', { cliente_id: c.id, metodo: 'Manual' })).status, 200);
  });

  it('valida días, motivo, fechas y solapamientos', async () => {
    const c = await ctx.crearClienta({ conMembresia: true, dias: 30 });
    const m = await congelable(c.id);
    assert.equal((await admin.post(`/api/membresias/${m.id}/congelar`, { dias: 0, motivo: 'x' })).status, 400);
    const largo = await admin.post(`/api/membresias/${m.id}/congelar`, { dias: 31, motivo: 'Viaje largo' });
    assert.equal(largo.status, 400, 'máximo 30 días calendario');
    assert.match(largo.datos.error, /30/);
    assert.equal((await admin.post(`/api/membresias/${m.id}/congelar`, { dias: 788777657567, motivo: 'Viaje' })).status, 400, 'número enorme');
    assert.equal((await admin.post(`/api/membresias/${m.id}/congelar`, { dias: 5 })).status, 400, 'sin motivo');
    assert.equal((await admin.post(`/api/membresias/${m.id}/congelar`, { dias: 5, motivo: 'Viaje', desde: '2020-01-01' })).status, 400, 'fecha pasada');
    assert.equal((await admin.post(`/api/membresias/${m.id}/congelar`, { dias: 5, motivo: 'Viaje' })).status, 201);
    assert.equal((await admin.post(`/api/membresias/${m.id}/congelar`, { dias: 3, motivo: 'Otra vez' })).status, 400, 'solapado');
  });

  it('el listado de membresías muestra el congelamiento vigente', async () => {
    const r = await admin.get('/api/membresias');
    assert.ok(r.datos.some(m => m.congelamiento && m.congelamiento.dias > 0));
  });
  it('el máximo depende de la membresía y descuenta los días ya usados', async () => {
    const mensual = await ctx.crearClienta({ conMembresia: true, dias: 30 });
    const m1 = await membresiaDe(mensual.id);
    const r = await admin.post(`/api/membresias/${m1.id}/congelar`, { dias: 3, motivo: 'Viaje' });
    assert.equal(r.status, 400);
    assert.match(r.datos.error, /no permite congelar/);

    const c = await ctx.crearClienta({ conMembresia: true, dias: 60 });
    await ctx.pool.query(
      "UPDATE clientes_membresias SET tipo = 'Membresía por 2 meses', catalogo_id = (SELECT id FROM membresias WHERE nombre = 'Membresía por 2 meses') WHERE cliente_id = ?", [c.id]);
    const m = await membresiaDe(c.id);
    assert.equal((await admin.post(`/api/membresias/${m.id}/congelar`, { dias: 8, motivo: 'Viaje' })).status, 400, 'la de 2 meses permite 7');
    const g = await admin.post(`/api/membresias/${m.id}/congelar`, { dias: 5, motivo: 'Viaje' });
    assert.equal(g.status, 201);
    const lista = await admin.get('/api/membresias');
    assert.deepEqual(lista.datos.find(x => x.id === m.id).congelar, { maximo: 7, usados: 5, quedan: 2 });
    await admin.post(`/api/membresias/congelamientos/${g.datos.id}/terminar`);
    const otra = await admin.post(`/api/membresias/${m.id}/congelar`, { dias: 7, motivo: 'Lesión' });
    assert.equal(otra.status, 201, 'al terminarlo antes de empezar, se devuelven los días: ' + JSON.stringify(otra.datos));
  });
});

describe('Avisos de vencimiento', () => {
  it('envía un solo aviso por membresía a quien vence pronto y no renovó', async () => {
    const avisos = require('../src/services/avisosService');
    const c = await ctx.crearClienta({ conMembresia: true, dias: 2 });
    await ctx.pool.query('UPDATE clientes SET correo = ? WHERE id = ?', [`aviso.${c.dni}@girlfit.test`, c.id]);
    const enviados = [];
    const enviar = async (d) => { enviados.push(d); return true; };
    await avisos.procesarAvisosAutomaticos({ enviar, forzar: true });
    await avisos.procesarAvisosAutomaticos({ enviar, forzar: true });
    const mios = enviados.filter(d => d.correo === `aviso.${c.dni}@girlfit.test`);
    assert.equal(mios.length, 1, 'no se repite el aviso');
    assert.equal(mios[0].diasRestantes, 2);
  });

  it('no avisa a quien ya renovó', async () => {
    const avisos = require('../src/services/avisosService');
    const c = await ctx.crearClienta({ conMembresia: true, dias: 1 });
    await ctx.pool.query('UPDATE clientes SET correo = ? WHERE id = ?', [`renovo.${c.dni}@girlfit.test`, c.id]);
    await admin.post('/api/membresias/renovar', { cliente_id: c.id, plan_id: plan.id, metodo_pago: 'Efectivo' });
    const enviados = [];
    await avisos.procesarAvisosAutomaticos({ enviar: async (d) => { enviados.push(d); return true; }, forzar: true });
    assert.ok(!enviados.some(d => d.correo === `renovo.${c.dni}@girlfit.test`));
  });
});

describe('Notificación de vencimiento en la app', () => {
  const push = require('../src/services/pushService');
  const avisos = require('../src/services/avisosService');
  const conApp = async (c) => ctx.pool.query('INSERT INTO push_dispositivos (cliente_id, token) VALUES (?, ?)', [c.id, `ExponentPushToken[vence${c.dni}]`]);
  const suyos = (c) => push.enviados.filter(m => m.to === `ExponentPushToken[vence${c.dni}]`);

  it('avisa una vez días antes y otra el día que vence, y abre Renovar', async () => {
    const c = await ctx.crearClienta({ conMembresia: true, dias: 3 });
    await conApp(c);
    await avisos.procesarPushVencimiento({ forzar: true });
    await avisos.procesarPushVencimiento({ forzar: true });
    assert.equal(suyos(c).length, 1, 'no se repite');
    assert.equal(suyos(c)[0].title, 'Tu membresía vence en 3 días');
    assert.deepEqual(suyos(c)[0].data, { pestana: 'inicio', abrir: 'renovar' });
    await ctx.pool.query('UPDATE clientes_membresias SET fecha_vencimiento = CURDATE() WHERE cliente_id = ?', [c.id]);
    await avisos.procesarPushVencimiento({ forzar: true });
    await avisos.procesarPushVencimiento({ forzar: true });
    assert.deepEqual(suyos(c).map(m => m.title), ['Tu membresía vence en 3 días', 'Tu membresía vence hoy']);
  });

  it('no avisa a quien ya renovó, ni de noche', async () => {
    const c = await ctx.crearClienta({ conMembresia: true, dias: 1 });
    await conApp(c);
    await avisos.procesarPushVencimiento({ ahora: new Date(2026, 0, 5, 22, 0) });
    assert.equal(suyos(c).length, 0, 'de noche no sale');
    await admin.post('/api/membresias/renovar', { cliente_id: c.id, plan_id: plan.id, metodo_pago: 'Efectivo' });
    await avisos.procesarPushVencimiento({ forzar: true });
    assert.equal(suyos(c).length, 0);
  });
});

describe('Socias que dejaron de venir', () => {
  const notif = require('../src/services/notificacionesService');
  const aviso = async (clave) => (await ctx.pool.query('SELECT titulo, detalle, enlace FROM notificaciones WHERE clave = ?', [clave]))[0][0];

  it('avisa en la campana el día que cumplen 14 días sin venir (una vez al día) y el reporte las muestra', async () => {
    const vino = await ctx.crearClienta({ conMembresia: true });
    const nunca = await ctx.crearClienta({ conMembresia: true });
    const nueva = await ctx.crearClienta({ conMembresia: true });
    await ctx.pool.query('UPDATE clientes_membresias SET fecha_inicio = CURDATE() - INTERVAL 20 DAY WHERE cliente_id = ?', [vino.id]);
    await ctx.pool.query('UPDATE clientes_membresias SET fecha_inicio = CURDATE() - INTERVAL 14 DAY WHERE cliente_id = ?', [nunca.id]);
    await ctx.pool.query("INSERT INTO asistencias (cliente_id, fecha_hora, estado) VALUES (?, NOW() - INTERVAL 14 DAY, 'Ingreso Exitoso')", [vino.id]);
    const dia = `p${vino.dni}`; // la clave del aviso lleva la fecha; aquí una propia de la prueba
    await notif.sociasSinVenir(dia);
    const n = await aviso(`inactivas:${dia}`);
    assert.ok(n, 'se creó el aviso');
    assert.match(n.titulo, /socias? dej(ó|aron) de venir/);
    assert.equal(n.enlace, '/reportes?lista=inactivas');
    await notif.sociasSinVenir(dia);
    const [[{ veces }]] = await ctx.pool.query('SELECT COUNT(*) veces FROM notificaciones WHERE clave = ?', [`inactivas:${dia}`]);
    assert.equal(Number(veces), 1);
    const r = await admin.get('/api/reportes/inactivas?dias=14');
    const ids = r.datos.filas.map(f => f.cliente_id);
    assert.ok(ids.includes(vino.id) && ids.includes(nunca.id), 'las dos que cumplen 14 días');
    assert.ok(!ids.includes(nueva.id), 'la recién inscrita no cuenta');
  });
});

describe('Reportes', () => {
  it('ingresos solo cuenta pagos cobrados, por día, método y tipo', async () => {
    const r = await admin.get('/api/reportes/ingresos');
    assert.equal(r.status, 200);
    const [[{ total }]] = await ctx.pool.query("SELECT COALESCE(SUM(monto), 0) total FROM pagos WHERE estado = 'Pagado' AND fecha_pago >= CURDATE() - INTERVAL 29 DAY");
    assert.equal(Number(r.datos.resumen.total), Number(total));
    assert.ok(r.datos.porTipo.length > 0 && r.datos.porMetodo.length > 0);
  });

  it('asistencias, por vencer e inactivas responden y exportan a Excel', async () => {
    for (const rep of ['asistencias', 'por-vencer', 'inactivas']) {
      assert.equal((await admin.get(`/api/reportes/${rep}`)).status, 200, rep);
      const csv = await admin.crudo(`/api/reportes/${rep}/exportar`);
      assert.equal(csv.status, 200, rep);
      assert.match(csv.headers.get('content-disposition'), /\.csv/);
    }
  });

  it('valida el rango de fechas', async () => {
    assert.equal((await admin.get('/api/reportes/ingresos?desde=2026-12-01&hasta=2026-01-01')).status, 400);
  });
});

describe('Cierre de caja', () => {
  it('calcula lo esperado, exige explicar diferencias y permite un cierre por día', async () => {
    const c = await ctx.crearClienta();
    await admin.post('/api/pagos', { cliente_id: c.id, concepto: 'Clase suelta', monto: 20, metodo_pago: 'Efectivo' });
    const estado = await admin.get('/api/caja');
    assert.equal(estado.status, 200);
    assert.equal(estado.datos.cerrado, false);
    const esperado = estado.datos.actual.esperadoEfectivo;
    assert.ok(esperado >= 20);

    const sinMotivo = await admin.post('/api/caja/cerrar', { declarado_efectivo: esperado - 5 });
    assert.equal(sinMotivo.status, 400, 'con faltante exige observaciones');
    const ok = await admin.post('/api/caja/cerrar', { declarado_efectivo: esperado - 5, observaciones: 'Faltó cambio de 5 soles' });
    assert.equal(ok.status, 201, JSON.stringify(ok.datos));
    assert.equal(ok.datos.diferencia, -5);
    assert.equal((await admin.post('/api/caja/cerrar', { declarado_efectivo: esperado })).status, 409, 'un cierre por día');
  });

  it('señala cambios hechos después del cierre', async () => {
    const c = await ctx.crearClienta();
    const p = await admin.post('/api/pagos', { cliente_id: c.id, concepto: 'Pago tardío', monto: 10, metodo_pago: 'Yape', operacion: op() });
    assert.equal(p.status, 201);
    const r = await admin.get('/api/caja');
    assert.equal(r.datos.cerrado, true);
    assert.equal(r.datos.cambiosPosteriores, true);
  });

  it('no permite cerrar un día futuro y la recepción sin el módulo no entra', async () => {
    assert.equal((await admin.post('/api/caja/cerrar', { fecha: '2099-01-01', declarado_efectivo: 0 })).status, 400);
    const recepcion = await ctx.cliente().login('recepcion');
    assert.equal((await recepcion.get('/api/caja')).status, 403);
    assert.equal((await recepcion.get('/api/reportes/ingresos')).status, 403);
  });
});
