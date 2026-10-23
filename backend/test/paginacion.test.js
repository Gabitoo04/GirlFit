// Paginación y búsqueda en el servidor: Clientes, Pagos y Membresías (?pagina=&por_pagina=&q=)
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx, admin, plan, clientas = [];
before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  [[plan]] = await ctx.pool.query("SELECT id FROM membresias WHERE estado = 'Activo' LIMIT 1");
  for (let i = 0; i < 3; i++) {
    const c = await ctx.crearClienta();
    await admin.post('/api/membresias/renovar', { cliente_id: c.id, plan_id: plan.id, metodo_pago: 'Efectivo' });
    clientas.push(c);
  }
});
after(() => ctx.cerrar());

describe('Paginación', () => {
  it('sin "pagina" los listados siguen devolviendo la lista completa (selectores de otras pantallas)', async () => {
    for (const url of ['/api/clientes', '/api/pagos', '/api/membresias']) {
      const r = await admin.get(url);
      assert.ok(Array.isArray(r.datos), url);
    }
  });

  it('Clientes: devuelve la página pedida con el total y busca por DNI en todas las páginas', async () => {
    const r = await admin.get('/api/clientes?pagina=1&por_pagina=2');
    assert.equal(r.datos.filas.length, 2);
    assert.ok(r.datos.total >= 3);
    assert.equal(r.datos.paginas, Math.ceil(r.datos.total / 2));
    assert.ok('patrones_count' in r.datos.filas[0], 'incluye los datos de biometría');
    const p2 = await admin.get('/api/clientes?pagina=2&por_pagina=2');
    assert.notEqual(p2.datos.filas[0].id, r.datos.filas[0].id, 'la página 2 es distinta');
    const b = await admin.get(`/api/clientes?pagina=1&q=${clientas[0].dni}`);
    assert.equal(b.datos.total, 1);
    assert.equal(b.datos.filas[0].documento, clientas[0].dni);
  });

  it('Pagos y Membresías: paginan y buscan por DNI de la clienta', async () => {
    const p = await admin.get(`/api/pagos?pagina=1&por_pagina=5&q=${clientas[1].dni}`);
    assert.equal(p.status, 200, JSON.stringify(p.datos));
    assert.ok(p.datos.filas.length >= 1 && p.datos.filas.every(x => x.cliente_dni === clientas[1].dni));
    const m = await admin.get(`/api/membresias?pagina=1&por_pagina=5&q=${clientas[2].dni}`);
    assert.equal(m.status, 200, JSON.stringify(m.datos));
    assert.ok(m.datos.filas.length >= 1 && m.datos.filas.every(x => x.Cliente.documento === clientas[2].dni));
    assert.ok('congelamiento' in m.datos.filas[0]);
  });

  it('buscador de clientas: solo activas, de a 10, y una puntual por id', async () => {
    await ctx.pool.query("UPDATE clientes SET estado = 'Inactivo' WHERE id = ?", [clientas[2].id]);
    try {
      const r = await admin.get(`/api/clientes?pagina=1&por_pagina=10&activos=1&q=${clientas[2].dni}`);
      assert.equal(r.datos.total, 0, 'la inactiva no aparece en el buscador');
      const todas = await admin.get(`/api/clientes?pagina=1&q=${clientas[2].dni}`);
      assert.equal(todas.datos.total, 1, 'en Clientes sí aparece');
    } finally {
      await ctx.pool.query("UPDATE clientes SET estado = 'Activo' WHERE id = ?", [clientas[2].id]);
    }
    const diez = await admin.get('/api/clientes?pagina=1&por_pagina=10&activos=1');
    assert.ok(diez.datos.filas.length <= 10);
    assert.ok(diez.datos.filas.every(c => c.estado === 'Activo'));
    const una = await admin.get(`/api/clientes?pagina=1&por_pagina=1&id=${clientas[0].id}`);
    assert.equal(una.datos.filas[0].id, clientas[0].id);
  });

  it('limita el tamaño de página y corrige valores inválidos', async () => {
    const r = await admin.get('/api/clientes?pagina=-3&por_pagina=5000');
    assert.equal(r.datos.pagina, 1);
    assert.equal(r.datos.por_pagina, 100);
  });
});
