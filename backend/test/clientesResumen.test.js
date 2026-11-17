// Clientes (diseño del prototipo): la lista trae la membresía actual, cuándo vence, su estado y la última visita;
// se filtra por estado con conteos, y la ficha lateral trae las últimas asistencias.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx, admin;
const lista = async (extra = '') => {
  const r = await admin.get(`/api/clientes?pagina=1&por_pagina=50&resumen=1${extra}`);
  assert.equal(r.status, 200, JSON.stringify(r.datos));
  return r.datos;
};

before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
});
after(() => ctx.cerrar());

describe('Clientes: membresía, estado y ficha', () => {
  it('cada clienta trae su estado de membresía y el filtro solo muestra ese estado', async () => {
    const activa = await ctx.crearClienta({ conMembresia: true, dias: 30 });
    const porVencer = await ctx.crearClienta({ conMembresia: true, dias: 3 });
    const vencida = await ctx.crearClienta({ conMembresia: true, dias: -5 });
    const congelada = await ctx.crearClienta({ conMembresia: true, dias: 40 });
    const sin = await ctx.crearClienta();
    const [[cm]] = await ctx.pool.query('SELECT id FROM clientes_membresias WHERE cliente_id = ?', [congelada.id]);
    await ctx.pool.query("INSERT INTO congelamientos (membresia_id, desde, hasta, dias, motivo) VALUES (?, CURDATE(), CURDATE() + INTERVAL 5 DAY, 5, 'Viaje')", [cm.id]);
    // Una cancelada más nueva no cuenta: manda la última que no está cancelada
    await ctx.pool.query("INSERT INTO clientes_membresias (cliente_id, tipo, precio, fecha_inicio, fecha_vencimiento, estado) VALUES (?, 'Anulada', 1, CURDATE(), CURDATE() + INTERVAL 90 DAY, 'Cancelada')", [activa.id]);

    const estado = async (c) => (await lista(`&q=${c.dni}`)).filas[0];
    const a = await estado(activa);
    assert.equal(a.estado_membresia, 'Activa');
    assert.equal(a.membresia, 'Membresía mensual');
    assert.equal(a.dias_restantes, 30);
    assert.equal((await estado(porVencer)).estado_membresia, 'Por vencer');
    assert.equal((await estado(vencida)).estado_membresia, 'Vencida');
    assert.equal((await estado(congelada)).estado_membresia, 'Congelada');
    const s = await estado(sin);
    assert.equal(s.estado_membresia, 'Sin membresía');
    assert.equal(s.vence, null);

    const d = await lista('&membresia=Por%20vencer');
    assert.ok(d.filas.length >= 1 && d.filas.every(f => f.estado_membresia === 'Por vencer'));
    assert.ok(d.filas.some(f => f.id === porVencer.id));
    assert.equal(d.total, d.conteo['Por vencer'], 'el conteo del filtro coincide con el total');
    const todas = await lista();
    assert.equal(Object.values(todas.conteo).reduce((x, y) => x + y, 0), todas.total, 'los conteos suman el total');
  });

  it('la búsqueda también limita los conteos, y sin resumen=1 la lista queda como antes', async () => {
    const c = await ctx.crearClienta({ conMembresia: true });
    const d = await lista(`&q=${c.dni}`);
    assert.equal(d.total, 1);
    assert.equal(d.conteo.Activa, 1);
    const simple = await admin.get(`/api/clientes?pagina=1&q=${c.dni}`);
    assert.equal(simple.datos.conteo, undefined);
    assert.equal(simple.datos.filas[0].estado_membresia, undefined);
  });

  it('ficha: última visita, últimas 5 asistencias (solo ingresos exitosos) y membresía actual', async () => {
    const c = await ctx.crearClienta({ conMembresia: true });
    for (let i = 1; i <= 6; i++) await ctx.pool.query('INSERT INTO asistencias (cliente_id, fecha_hora) VALUES (?, NOW() - INTERVAL ? DAY)', [c.id, i]);
    await ctx.pool.query("INSERT INTO asistencias (cliente_id, fecha_hora, estado) VALUES (?, NOW(), 'Denegado por Membresia')", [c.id]);
    const f = await admin.get(`/api/clientes/${c.id}/ficha`);
    assert.equal(f.status, 200);
    assert.equal(f.datos.asistencias.length, 5);
    assert.ok(f.datos.membresia_id);
    assert.equal(f.datos.estado_membresia, 'Activa');
    const fila = (await lista(`&q=${c.dni}`)).filas[0];
    assert.equal(new Date(fila.ultima_visita).getTime(), new Date(f.datos.asistencias[0]).getTime(), 'la última visita no cuenta los ingresos denegados');
    assert.equal((await admin.get('/api/clientes/99999999/ficha')).status, 404);
    assert.equal((await ctx.cliente().get(`/api/clientes/${c.id}/ficha`)).status, 401, 'sin sesión no entra');
  });
});
