// Aforo en vivo de la página web: personas que ingresaron en los últimos minutos (solo el número).
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx, admin;
before(async () => { ctx = await iniciar(); admin = await ctx.cliente().login('admin'); });
after(() => ctx.cerrar());

const publico = () => ctx.cliente().get('/api/publico/aforo');

describe('Aforo en vivo', () => {
  it('cuenta a quienes ingresaron en los últimos minutos, sin datos personales', async () => {
    assert.equal((await admin.put('/api/aforo', { activo: true, maximo: 10, minutos: 90 })).status, 200);
    const antes = (await publico()).datos;
    const a = await ctx.crearClienta({ conMembresia: true });
    const b = await ctx.crearClienta({ conMembresia: true });
    const vieja = await ctx.crearClienta({ conMembresia: true });
    assert.equal((await admin.post('/api/asistencias/registrar', { cliente_id: a.id, metodo: 'Manual' })).status, 200);
    assert.equal((await admin.post('/api/asistencias/registrar', { cliente_id: b.id, metodo: 'Manual' })).status, 200);
    await ctx.pool.query("INSERT INTO asistencias (cliente_id, estado, fecha_hora) VALUES (?, 'Ingreso Exitoso', NOW() - INTERVAL 3 HOUR)", [vieja.id]);
    const r = await publico();
    assert.equal(r.status, 200);
    assert.equal(r.datos.personas, antes.personas + 2, 'el ingreso de hace 3 horas ya no cuenta');
    assert.equal(r.datos.maximo, 10);
    assert.ok(['Tranquilo', 'Moderado', 'Lleno'].includes(r.datos.nivel));
    assert.deepEqual(Object.keys(r.datos).sort(), ['activo', 'maximo', 'minutos', 'nivel', 'personas', 'porcentaje'], 'solo números, sin nombres');
  });

  it('registrar la salida en recepción la descuenta del aforo al instante (una sola vez)', async () => {
    await admin.put('/api/aforo', { activo: true, maximo: 40, minutos: 90 });
    const c = await ctx.crearClienta({ conMembresia: true });
    assert.equal((await admin.post('/api/asistencias/registrar', { cliente_id: c.id, metodo: 'Manual' })).status, 200);
    const antes = (await publico()).datos.personas;
    const [[a]] = await ctx.pool.query("SELECT id FROM asistencias WHERE cliente_id = ? AND estado = 'Ingreso Exitoso'", [c.id]);
    const r = await admin.post(`/api/asistencias/${a.id}/salida`);
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.match(r.datos.salida, /^\d{2}:\d{2}$/);
    assert.equal((await publico()).datos.personas, antes - 1, 'ya no cuenta');
    assert.equal((await admin.post(`/api/asistencias/${a.id}/salida`)).status, 400, 'no se marca dos veces');
    const hoy = (await admin.get('/api/asistencias/hoy')).datos.find(x => x.id === a.id);
    assert.equal(hoy.salida, r.datos.salida);
    assert.equal((await ctx.cliente().post(`/api/asistencias/${a.id}/salida`)).status, 401);
  });

  it('una asistencia por día: otro registro el mismo día no crea otra asistencia (aunque ya haya salido)', async () => {
    const c = await ctx.crearClienta({ conMembresia: true });
    const registrar = () => admin.post('/api/asistencias/registrar', { cliente_id: c.id, metodo: 'Manual' });
    assert.equal((await registrar()).status, 200);
    const otra = await registrar();
    assert.equal(otra.status, 409);
    assert.match(otra.datos.error, /una asistencia por día/);
    const [[a]] = await ctx.pool.query("SELECT id FROM asistencias WHERE cliente_id = ? AND estado = 'Ingreso Exitoso'", [c.id]);
    await ctx.pool.query('UPDATE asistencias SET salida_en = NOW() WHERE id = ?', [a.id]);
    assert.equal((await registrar()).status, 409, 'tras su salida tampoco se registra otra');
    const [filas] = await ctx.pool.query("SELECT id FROM asistencias WHERE cliente_id = ? AND estado = 'Ingreso Exitoso'", [c.id]);
    assert.equal(filas.length, 1);
  });

  it('salida automática: a las 3 horas del ingreso se cierra sola (y no antes)', async (t) => {
    const [[{ m }]] = await ctx.pool.query('SELECT TIMESTAMPDIFF(MINUTE, CURDATE(), NOW()) AS m');
    if (m < 250) return t.skip('muy cerca de la medianoche');
    const asistencia = require('../src/services/asistenciaService');
    const vieja = await ctx.crearClienta({ conMembresia: true });
    const reciente = await ctx.crearClienta({ conMembresia: true });
    const [r1] = await ctx.pool.query("INSERT INTO asistencias (cliente_id, estado, observaciones, fecha_hora) VALUES (?, 'Ingreso Exitoso', 'Ingreso correcto mediante: Manual', NOW() - INTERVAL 200 MINUTE)", [vieja.id]);
    const [r2] = await ctx.pool.query("INSERT INTO asistencias (cliente_id, estado, observaciones, fecha_hora) VALUES (?, 'Ingreso Exitoso', 'Ingreso correcto mediante: Manual', NOW() - INTERVAL 60 MINUTE)", [reciente.id]);
    assert.ok(await asistencia.cerrarSalidasAutomaticas() >= 1);
    const [[a1]] = await ctx.pool.query('SELECT TIMESTAMPDIFF(MINUTE, fecha_hora, salida_en) AS min FROM asistencias WHERE id = ?', [r1.insertId]);
    const [[a2]] = await ctx.pool.query('SELECT salida_en FROM asistencias WHERE id = ?', [r2.insertId]);
    assert.equal(a1.min, 180, 'salida = ingreso + 3 h');
    assert.equal(a2.salida_en, null, 'la reciente sigue dentro');
    // La lista de hoy ya la muestra con su salida
    const hoy = (await admin.get('/api/asistencias/hoy')).datos.find(x => x.id === r1.insertId);
    assert.ok(hoy.salida);
  });

  it('salida automática: la pasada normal solo mira hoy y ayer; la del arranque cierra también las antiguas', async () => {
    const asistencia = require('../src/services/asistenciaService');
    const c1 = await ctx.crearClienta({ conMembresia: true });
    const c2 = await ctx.crearClienta({ conMembresia: true });
    const [vieja] = await ctx.pool.query("INSERT INTO asistencias (cliente_id, estado, observaciones, fecha_hora) VALUES (?, 'Ingreso Exitoso', 'Ingreso correcto mediante: Manual', CURDATE() - INTERVAL 10 DAY + INTERVAL 18 HOUR)", [c1.id]);
    const [anoche] = await ctx.pool.query("INSERT INTO asistencias (cliente_id, estado, observaciones, fecha_hora) VALUES (?, 'Ingreso Exitoso', 'Ingreso correcto mediante: Manual', CURDATE() - INTERVAL 1 DAY + INTERVAL 22 HOUR)", [c2.id]);
    const salida = async (id) => (await ctx.pool.query('SELECT salida_en FROM asistencias WHERE id = ?', [id]))[0][0].salida_en;
    await asistencia.cerrarSalidasAutomaticas();
    assert.equal(await salida(vieja.insertId), null, 'la de hace 10 días no la recorre la pasada normal');
    // La de anoche (22:00) se cierra a la 1:00 de hoy, salvo que todavía no hayan pasado 3 horas
    const [[{ pasaron }]] = await ctx.pool.query('SELECT NOW() >= CURDATE() + INTERVAL 1 HOUR AS pasaron');
    if (pasaron) assert.ok(await salida(anoche.insertId), 'la de anoche sí se cierra pasada la medianoche');
    await asistencia.cerrarSalidasAutomaticas({ todas: true });
    const [[a]] = await ctx.pool.query('SELECT TIMESTAMPDIFF(MINUTE, fecha_hora, salida_en) AS min FROM asistencias WHERE id = ?', [vieja.insertId]);
    assert.equal(a.min, 180, 'al arrancar se cierran también las antiguas (ingreso + 3 h)');
    // Las consultas de "hoy" usan el índice de fecha en vez de recorrer la tabla
    const [plan] = await ctx.pool.query("EXPLAIN SELECT id FROM asistencias a WHERE a.fecha_hora >= CURDATE() AND a.fecha_hora < CURDATE() + INTERVAL 1 DAY");
    assert.notEqual(plan[0].type, 'ALL', 'no recorre toda la tabla');
  });

  it('el nivel depende de la capacidad: con capacidad 1 ya está lleno', async () => {
    await admin.put('/api/aforo', { activo: true, maximo: 1, minutos: 90 });
    const r = (await publico()).datos;
    assert.ok(r.personas >= 1);
    assert.equal(r.nivel, 'Lleno');
    assert.equal(r.porcentaje, 100);
  });

  it('se puede ocultar; los ajustes se validan y solo los cambia el personal', async () => {
    assert.equal((await admin.put('/api/aforo', { activo: true, maximo: 0, minutos: 90 })).status, 400);
    assert.equal((await admin.put('/api/aforo', { activo: true, maximo: 40, minutos: 5 })).status, 400);
    assert.equal((await ctx.cliente().put('/api/aforo', { activo: false, maximo: 40, minutos: 90 })).status, 401);
    assert.equal((await admin.put('/api/aforo', { activo: false, maximo: 40, minutos: 90 })).status, 200);
    assert.deepEqual((await publico()).datos, { activo: false });
    const panel = await admin.get('/api/aforo');
    assert.equal(panel.datos.activo, false);
    await admin.put('/api/aforo', { activo: true, maximo: 40, minutos: 90 });
  });
});
