// Combos con descuento (pedido del docente): "creatina + guantes = total - oferta". El descuento sale solo en el
// carrito (panel, web y app) una vez por cada combo completo; queda guardado en la venta y en el detalle.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx, admin;
const productos = [], combos = [];
before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
});
after(async () => {
  try {
    if (combos.length) await ctx.pool.query("UPDATE combos SET estado = 'Eliminado' WHERE id IN (?)", [combos]);
    if (productos.length) await ctx.pool.query("UPDATE productos SET estado = 'Eliminado' WHERE id IN (?)", [productos]);
  } finally { await ctx.cerrar(); }
});

async function nuevoProducto(nombre, precio) {
  const r = await admin.post('/api/productos', { nombre: `${nombre} ${Date.now()}`, categoria: 'Suplementos', precio, stock: 50 });
  assert.ok([200, 201].includes(r.status), JSON.stringify(r.datos));
  productos.push(r.datos.id);
  return r.datos.id;
}

describe('Combos', () => {
  let creatina, guantes, shaker, combo;

  it('el panel crea un combo; valida productos, cantidades y descuento', async () => {
    creatina = await nuevoProducto('Creatina combo', '100.00');
    guantes = await nuevoProducto('Guantes combo', '30.00');
    shaker = await nuevoProducto('Shaker combo', '20.00');
    const mal = async (cuerpo, patron) => { const r = await admin.post('/api/combos', cuerpo); assert.equal(r.status, 400, JSON.stringify(r.datos)); assert.match(r.datos.error, patron); };
    await mal({ nombre: 'Uno solo', productos: [{ id: creatina, cantidad: 1 }], descuento: 5 }, /al menos 2 unidades/);
    await mal({ nombre: 'Repetido', productos: [{ id: creatina, cantidad: 1 }, { id: creatina, cantidad: 1 }], descuento: 5 }, /una sola vez/);
    await mal({ nombre: 'Muy caro', productos: [{ id: creatina, cantidad: 1 }, { id: guantes, cantidad: 1 }], descuento: 130 }, /menor que el precio/);
    await mal({ nombre: 'Sin descuento', productos: [{ id: creatina, cantidad: 1 }, { id: guantes, cantidad: 1 }], descuento: 0 }, /mayor (que|a) 0/);

    const r = await admin.post('/api/combos', { nombre: 'Combo Fuerza prueba', productos: [{ id: creatina, cantidad: 1 }, { id: guantes, cantidad: 1 }], descuento: '15' });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    combo = r.datos;
    combos.push(combo.id);
    assert.deepEqual([combo.precio_normal, combo.precio_combo, combo.estado], [130, 115, 'Activo']);
    // La web lo muestra
    const pub = (await ctx.cliente().get('/api/publico/combos')).datos.find(c => c.id === combo.id);
    assert.equal(pub.precio_combo, 115);
    assert.equal(pub.productos.length, 2);
  });

  it('el carrito aplica el descuento una vez por combo completo y la venta lo guarda', async () => {
    const c = await ctx.crearClienta({});
    const cot = async (carrito) => (await admin.post('/api/ventas/cotizar', { cliente_id: c.id, carrito })).datos;
    // Solo creatina: sin combo
    assert.equal((await cot([{ id: creatina, cantidad: 1 }])).descuento_combos, 0);
    // Creatina + guantes: 130 - 15
    let q = await cot([{ id: creatina, cantidad: 1 }, { id: guantes, cantidad: 1 }]);
    assert.deepEqual([q.total, q.descuento_combos, q.combos[0].veces], [115, 15, 1]);
    // 2 creatinas + 1 guante: un solo combo completo
    q = await cot([{ id: creatina, cantidad: 2 }, { id: guantes, cantidad: 1 }]);
    assert.deepEqual([q.total, q.descuento_combos], [215, 15]);
    // 2 y 2: dos veces
    q = await cot([{ id: creatina, cantidad: 2 }, { id: guantes, cantidad: 2 }, { id: shaker, cantidad: 1 }]);
    assert.deepEqual([q.total, q.descuento_combos, q.combos[0].veces], [250, 30, 2]);

    // La venta cobra lo mismo y guarda el detalle
    const v = await admin.post('/api/ventas', { cliente_id: c.id, carrito: [{ id: creatina, cantidad: 1 }, { id: guantes, cantidad: 1 }], metodo_pago: 'Efectivo' });
    assert.equal(v.status, 200, JSON.stringify(v.datos));
    const [[venta]] = await ctx.pool.query('SELECT v.id, v.total, v.descuento_combo, v.combos_texto, p.monto FROM ventas v JOIN pagos p ON p.id = v.pago_id WHERE v.cliente_id = ? ORDER BY v.id DESC LIMIT 1', [c.id]);
    assert.deepEqual([Number(venta.total), Number(venta.monto), Number(venta.descuento_combo)], [115, 115, 15]);
    assert.match(venta.combos_texto, /Combo Fuerza prueba \(−S\/ 15\.00\)/);
    const [detalle] = await ctx.pool.query('SELECT producto_id, descuento_combo FROM ventas_detalle WHERE venta_id = ? ORDER BY producto_id', [venta.id]);
    assert.equal(detalle.reduce((t, d) => t + Number(d.descuento_combo), 0), 15, 'el descuento se reparte entre los productos del combo');
    assert.ok(Number(detalle.find(d => d.producto_id === creatina).descuento_combo) > Number(detalle.find(d => d.producto_id === guantes).descuento_combo), 'según lo que pesa cada uno');
  });

  it('no se suma al precio de socia ni a la oferta: se cobra lo más barato', async () => {
    // Socia con 10% en los dos productos: creatina 90 y guantes 27 (117 sueltos)
    await admin.put(`/api/productos/${creatina}`, { descuento_socias: 10 });
    await admin.put(`/api/productos/${guantes}`, { descuento_socias: 10 });
    const socia = await ctx.crearClienta({ conMembresia: true });
    const cot = async () => (await admin.post('/api/ventas/cotizar', { cliente_id: socia.id, carrito: [{ id: creatina, cantidad: 1 }, { id: guantes, cantidad: 1 }] })).datos;
    // Combo de 15 (130 - 15 = 115): más barato que 117 → paga 115 y el combo figura con lo que ahorra extra (2)
    let q = await cot();
    assert.deepEqual([q.total, q.descuento_combos], [115, 2]);
    // Combo de 5 (125): sueltos con precio de socia salen más baratos → paga 117, sin combo
    await admin.put(`/api/combos/${combo.id}`, { nombre: 'Combo Fuerza prueba', productos: [{ id: creatina, cantidad: 1 }, { id: guantes, cantidad: 1 }], descuento: 5 });
    q = await cot();
    assert.deepEqual([q.total, q.descuento_combos, q.combos.length], [117, 0, 0]);
    // Oferta en la creatina (80): sueltos 110 < combo 125 → la web no lo muestra
    await admin.put(`/api/productos/${creatina}`, { descuento_socias: 0, precio_oferta: '80.00' });
    await admin.put(`/api/productos/${guantes}`, { descuento_socias: 0 });
    assert.equal((await ctx.cliente().get('/api/publico/combos')).datos.some(x => x.id === combo.id), false, 'si la oferta es más barata no se muestra');
    const otra = await ctx.crearClienta({});
    assert.equal((await admin.post('/api/ventas/cotizar', { cliente_id: otra.id, carrito: [{ id: creatina, cantidad: 1 }, { id: guantes, cantidad: 1 }] })).datos.total, 110);
    await admin.put(`/api/productos/${creatina}`, { precio_oferta: '' });
    await admin.put(`/api/combos/${combo.id}`, { nombre: 'Combo Fuerza prueba', productos: [{ id: creatina, cantidad: 1 }, { id: guantes, cantidad: 1 }], descuento: 15 });
  });

  it('pausado, vencido o eliminado no se aplica; editar cambia el descuento', async () => {
    const c = await ctx.crearClienta({});
    const carrito = [{ id: creatina, cantidad: 1 }, { id: guantes, cantidad: 1 }];
    const descuento = async () => (await admin.post('/api/ventas/cotizar', { cliente_id: c.id, carrito })).datos.descuento_combos;
    assert.equal((await admin.patch(`/api/combos/${combo.id}/estado`, { estado: 'Inactivo' })).status, 200);
    assert.equal(await descuento(), 0, 'pausado');
    assert.equal((await ctx.cliente().get('/api/publico/combos')).datos.some(x => x.id === combo.id), false);
    await admin.patch(`/api/combos/${combo.id}/estado`, { estado: 'Activo' });
    const ed = await admin.put(`/api/combos/${combo.id}`, { nombre: 'Combo Fuerza prueba', productos: [{ id: creatina, cantidad: 1 }, { id: guantes, cantidad: 1 }], descuento: 20 });
    assert.equal(ed.status, 200, JSON.stringify(ed.datos));
    assert.equal(await descuento(), 20);
    await ctx.pool.query('UPDATE combos SET vigente_hasta = CURDATE() - INTERVAL 1 DAY WHERE id = ?', [combo.id]);
    assert.equal(await descuento(), 0, 'vencido');
    await ctx.pool.query('UPDATE combos SET vigente_hasta = NULL WHERE id = ?', [combo.id]);
    assert.equal((await admin.del(`/api/combos/${combo.id}`)).status, 200);
    assert.equal(await descuento(), 0, 'eliminado');
    const [[fila]] = await ctx.pool.query('SELECT estado FROM combos WHERE id = ?', [combo.id]);
    assert.equal(fila.estado, 'Eliminado', 'borrado lógico');
    assert.equal((await admin.get('/api/combos')).datos.some(x => x.id === combo.id), false);
    // Sin sesión no
    assert.equal((await ctx.cliente().get('/api/combos')).status, 401);
  });
});
