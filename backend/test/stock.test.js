// Alertas de stock bajo: al llegar al mínimo del producto se avisa por correo a los administradores una sola vez;
// al reponer el stock se puede volver a avisar.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');
const stock = require('../src/services/stockService');

let ctx, admin, email;
before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  email = require('../src/services/emailService');
  await stock.revisar(); // se avisa lo que ya estaba bajo en la BD de prueba antes de empezar
});
after(() => ctx.cerrar());

const avisos = (nombre) => (email.enviados || []).filter(c => /Stock bajo/.test(c.subject) && c.html.includes(nombre));
async function producto(nombre, cantidad, minimo) {
  const r = await admin.post('/api/productos', { nombre, categoria: 'Bebidas', precio: 5, stock: cantidad, stock_minimo: minimo, estado: 'Activo' });
  assert.ok(r.status < 300, JSON.stringify(r.datos));
  const [[p]] = await ctx.pool.query('SELECT * FROM productos WHERE nombre = ? ORDER BY id DESC LIMIT 1', [nombre]);
  return p;
}
const vender = async (p, cantidad) => {
  const c = await ctx.crearClienta();
  const r = await admin.post('/api/ventas', { cliente_id: c.id, carrito: [{ id: p.id, cantidad }], metodo_pago: 'Efectivo' });
  assert.ok(r.status < 300, JSON.stringify(r.datos));
  await stock.revisar();
};

describe('Alertas de stock bajo', () => {
  it('una venta que deja el producto en su mínimo avisa a los administradores una sola vez', async () => {
    const nombre = `Agua Stock ${Date.now()}`;
    const p = await producto(nombre, 6, 5);
    await stock.revisar();
    assert.equal(avisos(nombre).length, 0, 'con 6 y mínimo 5 no avisa');
    await vender(p, 1);
    const [aviso] = avisos(nombre);
    assert.ok(aviso, 'avisó al llegar a 5');
    assert.match(aviso.to, /admin@girlfit\.test/);
    assert.ok(!aviso.to.includes('recepcion@'), 'solo a administradores');
    assert.match(aviso.html, /quedan 5 \(mínimo 5\)/);
    await vender(p, 1);
    assert.equal(avisos(nombre).length, 1, 'no repite el aviso mientras siga bajo');
  });

  it('al reponer se puede volver a avisar; agotado se marca como tal', async () => {
    const nombre = `Barra Stock ${Date.now()}`;
    const p = await producto(nombre, 2, 3);
    await stock.revisar();
    assert.equal(avisos(nombre).length, 1);
    assert.equal((await admin.put(`/api/productos/${p.id}`, { stock: 20 })).status, 200);
    await stock.revisar();
    const [[repuesto]] = await ctx.pool.query('SELECT alerta_stock_en FROM productos WHERE id = ?', [p.id]);
    assert.equal(repuesto.alerta_stock_en, null, 'repuesto: se borra la marca');
    assert.equal((await admin.put(`/api/productos/${p.id}`, { stock: 0 })).status, 200);
    await stock.revisar();
    const nuevos = avisos(nombre);
    assert.equal(nuevos.length, 2, 'volvió a avisar');
    assert.match(nuevos[1].html, /AGOTADO/);
  });

  it('el stock mínimo se valida y el dashboard cuenta según el mínimo de cada producto', async () => {
    assert.equal((await admin.post('/api/productos', { nombre: 'Mal Mínimo', categoria: 'Bebidas', precio: 5, stock: 3, stock_minimo: -1 })).status, 400);
    const p = await producto(`Gel Stock ${Date.now()}`, 8, 10);
    const bajos = await stock.bajos();
    assert.ok(bajos.some(b => b.id === p.id), 'con 8 y mínimo 10 está bajo');
    const d = await admin.get('/api/dashboard/stats');
    assert.equal(d.status, 200);
    assert.ok(Number(d.datos.stats.productosBajos) >= 1);
  });
});

describe('Carrito con el mismo producto en varias líneas', () => {
  const ventas = () => require('../src/repositories/ventaRepository');
  async function producto(stockInicial) {
    const [r] = await ctx.pool.query("INSERT INTO productos (nombre, precio, stock, estado) VALUES (?, 10, ?, 'Activo')", [`Carrito ${Date.now()}${Math.random()}`, stockInicial]);
    return r.insertId;
  }
  const stockDe = async (id) => (await ctx.pool.query('SELECT stock FROM productos WHERE id = ?', [id]))[0][0].stock;

  it('se suman las líneas: si en total no alcanza, no se vende y el stock no queda negativo', async () => {
    const id = await producto(2);
    const carrito = [{ id, cantidad: 2 }, { id, cantidad: 1 }];
    await assert.rejects(ventas().calcularTotal(carrito), /Stock insuficiente/);
    const c = await ctx.crearClienta();
    await assert.rejects(ventas().ejecutarVenta(c.id, carrito, 'Efectivo'), /Stock insuficiente/);
    assert.equal(await stockDe(id), 2);
  });

  it('si alcanza, se vende como una sola línea con el total correcto', async () => {
    const id = await producto(5);
    const c = await ctx.crearClienta();
    assert.equal(await ventas().calcularTotal([{ id, cantidad: 1 }, { id, cantidad: 2 }]), 30);
    const v = await ventas().ejecutarVenta(c.id, [{ id, cantidad: 1 }, { id, cantidad: 2 }], 'Efectivo');
    assert.equal(v.montoTotal, 30);
    assert.equal(v.items.length, 1);
    assert.equal(await stockDe(id), 2);
  });
});
