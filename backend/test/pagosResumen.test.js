// Ventas (Pagos con el diseño del prototipo): la lista se filtra por rango de fechas y por tipo (membresía, tienda,
// delivery, por validar o anulados), trae el tipo de cada pago y los totales del rango.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx, admin;
const lista = async (extra = '') => {
  const r = await admin.get(`/api/pagos?pagina=1&por_pagina=50&resumen=1${extra}`);
  assert.equal(r.status, 200, JSON.stringify(r.datos));
  return r.datos;
};
async function pago(c, { monto = 10, estado = 'Pagado', fecha = 'NOW()', membresia = null, concepto = 'Prueba ventas' } = {}) {
  const [r] = await ctx.pool.query(`INSERT INTO pagos (cliente_id, membresia_id, concepto, monto, metodo_pago, estado, fecha_pago) VALUES (?, ?, ?, ?, 'Efectivo', ?, ${fecha})`,
    [c.id, membresia, concepto, monto, estado]);
  return r.insertId;
}

before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
});
after(() => ctx.cerrar());

describe('Pagos: rango, tipo y totales', () => {
  it('cada pago trae su tipo y el filtro por tipo solo muestra ese tipo', async () => {
    const c = await ctx.crearClienta({ conMembresia: true });
    const marca = `Tipos ${Date.now()}`;
    const [[cm]] = await ctx.pool.query('SELECT id FROM clientes_membresias WHERE cliente_id = ?', [c.id]);
    const idM = await pago(c, { membresia: cm.id, concepto: marca });
    const idT = await pago(c, { concepto: marca });
    await ctx.pool.query('INSERT INTO ventas (cliente_id, pago_id, total) VALUES (?, ?, 10)', [c.id, idT]);
    const idD = await pago(c, { concepto: marca });
    await ctx.pool.query("INSERT INTO ventas (cliente_id, pago_id, total, tipo_entrega) VALUES (?, ?, 10, 'Delivery')", [c.id, idD]);
    const d = await lista(`&rango=hoy&q=${encodeURIComponent(marca)}`);
    const tipo = (id) => d.filas.find(f => f.id === id).tipo;
    assert.deepEqual([tipo(idM), tipo(idT), tipo(idD)], ['membresia', 'tienda', 'delivery']);
    assert.deepEqual([d.resumen.conteo.membresia, d.resumen.conteo.tienda, d.resumen.conteo.delivery, d.resumen.conteo.todos], [1, 1, 1, 3]);
    const solo = await lista(`&rango=hoy&tipo=tienda&q=${encodeURIComponent(marca)}`);
    assert.deepEqual(solo.filas.map(f => f.id), [idT]);
  });

  it('rango: hoy no incluye lo de ayer, ayer sí; los totales separan cobrado, por validar y anulados', async () => {
    const c = await ctx.crearClienta();
    const marca = `Rango ${Date.now()}`;
    const hoy = await pago(c, { monto: 40, concepto: marca });
    await pago(c, { monto: 25, estado: 'Pendiente', concepto: marca });
    await pago(c, { monto: 99, estado: 'Cancelado', concepto: marca });
    const ayer = await pago(c, { monto: 15, fecha: 'CURDATE() - INTERVAL 1 DAY + INTERVAL 10 HOUR', concepto: marca });
    const q = `&q=${encodeURIComponent(marca)}`;
    const dHoy = await lista(`&rango=hoy${q}`);
    assert.ok(dHoy.filas.some(f => f.id === hoy) && !dHoy.filas.some(f => f.id === ayer));
    assert.deepEqual([dHoy.resumen.cobrado, dHoy.resumen.pendientes, dHoy.resumen.por_validar, dHoy.resumen.anulados], [40, 1, 25, 1]);
    const dAyer = await lista(`&rango=ayer${q}`);
    assert.deepEqual(dAyer.filas.map(f => f.id), [ayer]);
    assert.equal((await lista(`&rango=semana${q}`)).total, 4);
    assert.equal((await lista(q)).total, 4, 'sin rango: todos');
    const pend = await lista(`&rango=hoy&tipo=Pendiente${q}`);
    assert.ok(pend.filas.length === 1 && pend.filas[0].estado === 'Pendiente');
    const anul = await lista(`&rango=hoy&tipo=Cancelado${q}`);
    assert.ok(anul.filas.length === 1 && anul.filas[0].estado === 'Cancelado');
  });

  it('un comprobante de Yape en revisión se marca en su pago', async () => {
    const c = await ctx.crearClienta();
    const id = await pago(c, { estado: 'Pendiente', concepto: `Yape ${Date.now()}` });
    const [r] = await ctx.pool.query("INSERT INTO comprobantes_yape (pago_id, cliente_id, archivo, operacion) VALUES (?, ?, ?, '12345678')", [id, c.id, `prueba-${id}-${Date.now()}.jpg`]);
    const d = await lista(`&tipo=Pendiente&q=${id ? encodeURIComponent('Yape') : ''}`);
    assert.equal(d.filas.find(f => f.id === id).yape_id, r.insertId);
  });
});
