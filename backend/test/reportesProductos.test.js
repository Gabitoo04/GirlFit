// Reportes → Productos vendidos: unidades y monto de cada producto en el período, separados entre la venta en el
// local (recepción) y la tienda web/app (recojo o delivery). Los pagos anulados no cuentan.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx, admin;
const productos = [];

before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
});
after(async () => {
  try { if (productos.length) await ctx.pool.query("UPDATE productos SET estado = 'Eliminado' WHERE id IN (?)", [productos]); } finally { await ctx.cerrar(); }
});

async function nuevoProducto(nombre, precio) {
  const r = await admin.post('/api/productos', { nombre: `${nombre} ${Date.now()}`, categoria: 'Suplementos', precio, stock: 50 });
  assert.ok([200, 201].includes(r.status), JSON.stringify(r.datos));
  productos.push(r.datos.id);
  return r.datos.id;
}

// Pedido de la tienda web ya cobrado (o anulado), escrito directo en la base de pruebas
async function pedidoWeb(clienteId, productoId, cantidad, precio, estado = 'Pagado') {
  const total = cantidad * precio;
  const [p] = await ctx.pool.query("INSERT INTO pagos (cliente_id, monto, concepto, metodo_pago, estado, canal) VALUES (?, ?, 'Compra en la tienda web', 'Tarjeta', ?, 'En línea')", [clienteId, total, estado]);
  const [v] = await ctx.pool.query("INSERT INTO ventas (cliente_id, pago_id, total, entrega, tipo_entrega) VALUES (?, ?, ?, 'Por recoger', 'Recojo')", [clienteId, p.insertId, total]);
  await ctx.pool.query('INSERT INTO ventas_detalle (venta_id, producto_id, cantidad, precio_unitario, subtotal) VALUES (?, ?, ?, ?, ?)', [v.insertId, productoId, cantidad, precio, total]);
}

describe('Reportes: productos vendidos', () => {
  it('cuenta unidades y monto por producto, separa local y web, ordena del más vendido y no cuenta lo anulado', async () => {
    const hoy = require('../src/utils/constantes').fechaLocal();
    const c = await ctx.crearClienta({});
    const creatina = await nuevoProducto('Creatina reporte', '100.00');
    const guantes = await nuevoProducto('Guantes reporte', '30.00');
    const v = await admin.post('/api/ventas', { cliente_id: c.id, carrito: [{ id: creatina, cantidad: 2 }, { id: guantes, cantidad: 1 }], metodo_pago: 'Efectivo' });
    assert.equal(v.status, 200, JSON.stringify(v.datos));
    await pedidoWeb(c.id, creatina, 3, 100);
    await pedidoWeb(c.id, guantes, 5, 30, 'Cancelado');

    const r = await admin.get(`/api/reportes/productos?desde=${hoy}&hasta=${hoy}`);
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const fila = (id) => r.datos.filas.find(f => f.id === id);
    assert.deepEqual([fila(creatina).unidades, fila(creatina).unidades_local, fila(creatina).unidades_web, fila(creatina).monto, fila(creatina).monto_web],
      [5, 2, 3, 500, 300]);
    assert.deepEqual([fila(guantes).unidades, fila(guantes).unidades_web, fila(guantes).monto], [1, 0, 30], 'el pedido anulado no cuenta');
    const orden = r.datos.filas.map(f => f.id);
    assert.ok(orden.indexOf(creatina) < orden.indexOf(guantes), 'del más vendido al menos vendido');
    assert.equal(r.datos.resumen.unidades, r.datos.filas.reduce((t, f) => t + f.unidades, 0));

    // Otro período: no aparece
    assert.equal((await admin.get('/api/reportes/productos?desde=2001-01-01&hasta=2001-01-31')).datos.filas.length, 0);
    // Excel
    const csv = await admin.crudo(`/api/reportes/productos/exportar?desde=${hoy}&hasta=${hoy}`);
    assert.equal(csv.status, 200);
    assert.match(await csv.text(), /Creatina reporte/);
    // Solo con permiso de Reportes
    assert.equal((await ctx.cliente().get(`/api/reportes/productos?desde=${hoy}&hasta=${hoy}`)).status, 401);
  });

  it('balance de ingresos: separa membresías, tienda en el local y tienda online, con su % y por día', async () => {
    const hoy = require('../src/utils/constantes').fechaLocal();
    const leer = async () => (await admin.get(`/api/reportes/ingresos?desde=${hoy}&hasta=${hoy}`)).datos;
    const grupo = (d, g) => (d.balance.grupos.find(x => x.grupo === g) || { total: 0 }).total;
    const antes = await leer();
    const c = await ctx.crearClienta({});
    const prod = await nuevoProducto('Shaker balance', '40.00');
    assert.equal((await admin.post('/api/ventas', { cliente_id: c.id, carrito: [{ id: prod, cantidad: 1 }], metodo_pago: 'Efectivo' })).status, 200);
    await pedidoWeb(c.id, prod, 2, 40);
    await pedidoWeb(c.id, prod, 9, 40, 'Cancelado');
    await ctx.pool.query("INSERT INTO pagos (cliente_id, monto, concepto, metodo_pago, estado, canal) VALUES (?, 120, 'Renovación - Membresía mensual', 'Efectivo', 'Pagado', 'Presencial')", [c.id]);
    await ctx.pool.query("INSERT INTO pagos (cliente_id, monto, concepto, metodo_pago, estado, canal) VALUES (?, 30, 'Cambio de membresía - Membresía por 2 meses', 'Efectivo', 'Pagado', 'Presencial')", [c.id]);
    const d = await leer();
    const sube = (g) => Math.round((grupo(d, g) - grupo(antes, g)) * 100) / 100;
    assert.deepEqual([sube('Membresías'), sube('Tienda en el local'), sube('Tienda online')], [150, 40, 80]);
    assert.ok(d.balance.grupos.every(g => g.porcentaje >= 0 && g.porcentaje <= 100));
    const sumaGrupos = d.balance.grupos.reduce((t, g) => t + g.total, 0);
    assert.equal(Math.round(sumaGrupos * 100), Math.round(Number(d.resumen.total) * 100), 'las partes suman el total cobrado');
    const delDia = d.balance.porPeriodo.find(p => p.periodo === hoy);
    assert.equal(delDia['Tienda online'], grupo(d, 'Tienda online'));
    // "¿Por qué pagaron?" ya no junta la tienda en una sola "Venta"
    const tipos = d.porTipo.map(t => t.tipo);
    assert.ok(tipos.includes('Tienda en el local') && tipos.includes('Tienda online') && !tipos.includes('Venta'));
    const csv = await (await admin.crudo(`/api/reportes/ingresos/exportar?desde=${hoy}&hasta=${hoy}`)).text();
    assert.match(csv, /Tienda online S\//);
  });
});
