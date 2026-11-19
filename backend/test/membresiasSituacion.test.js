// Membresías (diseño del prototipo): la lista se filtra por situación en el servidor (no solo la página que se ve)
// y trae cuántas hay en cada una: vigente, por vencer, vencida, congelada y anulada.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx, admin;
const lista = async (extra = '') => {
  const r = await admin.get(`/api/membresias?pagina=1&por_pagina=50&resumen=1${extra}`);
  assert.equal(r.status, 200, JSON.stringify(r.datos));
  return r.datos;
};
const idDe = async (c) => (await ctx.pool.query('SELECT id FROM clientes_membresias WHERE cliente_id = ?', [c.id]))[0][0].id;

before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
});
after(() => ctx.cerrar());

describe('Membresías: situación y conteos', () => {
  it('filtra por situación y los conteos coinciden con el filtro', async () => {
    const vig = await ctx.crearClienta({ conMembresia: true, dias: 40 });
    const pv = await ctx.crearClienta({ conMembresia: true, dias: 2 });
    const ven = await ctx.crearClienta({ conMembresia: true, dias: -3 });
    const cong = await ctx.crearClienta({ conMembresia: true, dias: 30 });
    const anu = await ctx.crearClienta({ conMembresia: true, dias: 30 });
    await ctx.pool.query("INSERT INTO congelamientos (membresia_id, desde, hasta, dias, motivo) VALUES (?, CURDATE(), CURDATE() + INTERVAL 4 DAY, 4, 'Viaje')", [await idDe(cong)]);
    await ctx.pool.query("UPDATE clientes_membresias SET estado = 'Cancelada' WHERE id = ?", [await idDe(anu)]);

    const situacionDe = async (c, sit) => (await lista(`&situacion=${sit}&q=${c.dni}`)).filas.map(f => f.cliente_id);
    assert.deepEqual(await situacionDe(vig, 'vigente'), [vig.id]);
    assert.deepEqual(await situacionDe(pv, 'porvencer'), [pv.id]);
    assert.deepEqual(await situacionDe(ven, 'vencida'), [ven.id]);
    assert.deepEqual(await situacionDe(cong, 'congelada'), [cong.id]);
    assert.deepEqual(await situacionDe(anu, 'anulada'), [anu.id]);
    assert.deepEqual(await situacionDe(vig, 'porvencer'), [], 'una vigente no sale en por vencer');
    assert.deepEqual(await situacionDe(cong, 'activas'), [cong.id], 'la congelada cuenta como activa');
    assert.deepEqual(await situacionDe(ven, 'activas'), []);

    const todas = await lista();
    assert.equal(todas.conteo.todas, todas.total);
    assert.equal(todas.conteo.activas, todas.conteo.vigente + todas.conteo.porvencer + todas.conteo.congelada);
    const pvs = await lista('&situacion=porvencer');
    assert.equal(pvs.total, todas.conteo.porvencer);
    assert.ok(pvs.filas.every(f => f.estado === 'Activa'));
  });

  it('una fila por clienta: la renovación reemplaza a la vencida en la lista y las anteriores quedan en su historial', async () => {
    const c = await ctx.crearClienta({ conMembresia: true, dias: 160 });
    const ins = (inicio, fin, estado) => ctx.pool.query(
      "INSERT INTO clientes_membresias (cliente_id, tipo, precio, fecha_inicio, fecha_vencimiento, estado) VALUES (?, 'Membresía mensual', 100, CURDATE() - INTERVAL ? DAY, CURDATE() - INTERVAL ? DAY, ?)",
      [c.id, inicio, fin, estado]);
    await ins(900, 700, 'Activa'); // la de hace años, vencida
    await ins(30, 0, 'Cancelada'); // una anulada no le gana a la vigente

    const r = await lista(`&q=${c.dni}`);
    assert.equal(r.total, 1, 'sale una sola vez');
    assert.equal(r.filas[0].estado, 'Activa');
    assert.deepEqual([r.conteo.todas, r.conteo.vigente, r.conteo.vencida, r.conteo.anulada], [1, 1, 0, 0], 'no cuenta como vencida si ya renovó');
    assert.deepEqual((await lista(`&situacion=vencida&q=${c.dni}`)).filas, [], 'no sale para recordarle renovar');

    const h = await admin.get(`/api/membresias/historial/${c.id}`);
    assert.equal(h.status, 200, JSON.stringify(h.datos));
    assert.deepEqual(h.datos.map(x => [x.situacion, x.principal]), [['vigente', true], ['anulada', false], ['vencida', false]]);
    assert.equal((await ctx.pool.query('SELECT COUNT(*) AS n FROM clientes_membresias WHERE cliente_id = ?', [c.id]))[0][0].n, 3, 'no se borra ninguna');
    assert.equal((await admin.get('/api/membresias/historial/abc')).status, 400);
  });

  it('si la actual se anula, vuelve a verse la anterior; si todas están anuladas, la última anulada', async () => {
    const c = await ctx.crearClienta({ conMembresia: true, dias: 20 });
    const [[m]] = await ctx.pool.query('SELECT id FROM clientes_membresias WHERE cliente_id = ?', [c.id]);
    await ctx.pool.query("INSERT INTO clientes_membresias (cliente_id, tipo, precio, fecha_inicio, fecha_vencimiento, estado) VALUES (?, 'Membresía mensual', 100, CURDATE() - INTERVAL 60 DAY, CURDATE() - INTERVAL 30 DAY, 'Activa')", [c.id]);
    await ctx.pool.query("UPDATE clientes_membresias SET estado = 'Cancelada' WHERE id = ?", [m.id]);
    let r = await lista(`&q=${c.dni}`);
    assert.deepEqual([r.total, r.conteo.vencida], [1, 1]);
    await ctx.pool.query("UPDATE clientes_membresias SET estado = 'Cancelada' WHERE cliente_id = ?", [c.id]);
    r = await lista(`&q=${c.dni}`);
    assert.deepEqual([r.total, r.conteo.anulada, r.filas[0].id], [1, 1, m.id]);
  });

  it('el interruptor "A la venta" del catálogo cambia solo el estado y la web deja de mostrarla', async () => {
    const [[m]] = await ctx.pool.query("SELECT id, nombre, precio, duracion_dias FROM membresias WHERE estado = 'Activo' ORDER BY id LIMIT 1");
    const r = await admin.put(`/api/catalogo/${m.id}`, { estado: 'Inactivo' });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const [[d]] = await ctx.pool.query('SELECT estado, nombre, precio, duracion_dias FROM membresias WHERE id = ?', [m.id]);
    assert.deepEqual([d.estado, d.nombre, Number(d.precio), d.duracion_dias], ['Inactivo', m.nombre, Number(m.precio), m.duracion_dias], 'lo demás no cambia');
    const web = await ctx.cliente().get('/api/catalogo');
    if (web.status === 200 && Array.isArray(web.datos)) assert.ok(!web.datos.some(x => x.id === m.id && x.estado === 'Activo'));
    assert.equal((await admin.put(`/api/catalogo/${m.id}`, { estado: 'Activo' })).status, 200);
  });
});
