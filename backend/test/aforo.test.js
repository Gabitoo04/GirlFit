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

  it('reingreso el mismo día: bloqueado mientras está dentro, permitido tras registrar su salida (nuevo registro)', async () => {
    const c = await ctx.crearClienta({ conMembresia: true });
    const registrar = () => admin.post('/api/asistencias/registrar', { cliente_id: c.id, metodo: 'Manual' });
    assert.equal((await registrar()).status, 200);
    const dentro = await registrar();
    assert.equal(dentro.status, 409, 'sigue dentro');
    assert.match(dentro.datos.error, /registra primero su salida/);
    const [[a]] = await ctx.pool.query("SELECT id FROM asistencias WHERE cliente_id = ? AND estado = 'Ingreso Exitoso'", [c.id]);
    assert.equal((await admin.post(`/api/asistencias/${a.id}/salida`)).status, 200);
    const otra = await registrar();
    assert.equal(otra.status, 200, JSON.stringify(otra.datos));
    assert.match(otra.datos.mensaje, /Reingreso/);
    const [filas] = await ctx.pool.query("SELECT id, salida_en FROM asistencias WHERE cliente_id = ? AND estado = 'Ingreso Exitoso' ORDER BY id", [c.id]);
    assert.equal(filas.length, 2, 'la primera no se reabre: se crea otra');
    assert.ok(filas[0].salida_en && !filas[1].salida_en);
    assert.equal((await registrar()).status, 409, 'de nuevo dentro');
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
