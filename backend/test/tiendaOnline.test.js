// Tienda online (pedido del docente): todos los pedidos de la web y la app del período con su resumen.
// No entran las ventas del local (recepción); los anulados se listan pero no suman.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx, admin, producto;
before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  [[producto]] = await ctx.pool.query("SELECT id FROM productos WHERE nombre = 'Proteína de prueba'");
  await ctx.pool.query('UPDATE productos SET stock = 100 WHERE id = ?', [producto.id]);
});
after(() => ctx.cerrar());

// Pedido online escrito directo en la base de pruebas
async function pedido(clienteId, { tipo = 'Recojo', alRecibir = false, estado = 'Pagado', total = 50, entrega } = {}) {
  const [p] = await ctx.pool.query("INSERT INTO pagos (cliente_id, monto, concepto, metodo_pago, estado, canal) VALUES (?, ?, 'Compra Tienda', ?, ?, ?)",
    [clienteId, total, alRecibir ? 'Efectivo' : 'Tarjeta', estado, alRecibir ? 'Presencial' : 'En línea']);
  const [v] = await ctx.pool.query('INSERT INTO ventas (cliente_id, pago_id, total, entrega, tipo_entrega, contraentrega, distrito_envio) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [clienteId, p.insertId, total, entrega || (tipo === 'Delivery' ? 'Por enviar' : 'Por recoger'), tipo, alRecibir ? 1 : 0, tipo === 'Delivery' ? 'Chiclayo' : null]);
  await ctx.pool.query('INSERT INTO ventas_detalle (venta_id, producto_id, cantidad, precio_unitario, subtotal) VALUES (?, ?, 1, ?, ?)', [v.insertId, producto.id, total, total]);
  return v.insertId;
}

describe('Tienda online', () => {
  it('lista los pedidos online del período con su resumen; filtra por entrega, pago y búsqueda', async () => {
    const hoy = require('../src/utils/constantes').fechaLocal();
    const c = await ctx.crearClienta({});
    await ctx.pool.query("UPDATE clientes SET nombre = 'Valeria Online Prueba' WHERE id = ?", [c.id]);
    const leer = async (extra = '') => (await admin.get(`/api/ventas/online?desde=${hoy}&hasta=${hoy}${extra}`)).datos;
    const antes = (await leer()).resumen;

    const recojo = await pedido(c.id, { total: 40 });
    await pedido(c.id, { tipo: 'Delivery', alRecibir: true, estado: 'Pendiente', total: 60 });
    await pedido(c.id, { tipo: 'Delivery', total: 100 });
    await pedido(c.id, { total: 999, estado: 'Cancelado' });
    // Venta en el local: no es de la tienda online
    assert.equal((await admin.post('/api/ventas', { cliente_id: c.id, carrito: [{ id: producto.id, cantidad: 1 }], metodo_pago: 'Efectivo' })).status, 200);

    const d = await leer();
    const sube = (a, b) => Math.round((a - b) * 100) / 100;
    assert.equal(d.resumen.pedidos - antes.pedidos, 3, 'el anulado y la venta del local no cuentan');
    assert.equal(d.resumen.anulados - antes.anulados, 1);
    assert.equal(sube(d.resumen.vendido, antes.vendido), 200);
    assert.equal(sube(d.resumen.cobrado, antes.cobrado), 140);
    assert.equal(sube(d.resumen.por_cobrar, antes.por_cobrar), 60);
    assert.deepEqual([d.resumen.recojo.n - antes.recojo.n, d.resumen.delivery.n - antes.delivery.n], [1, 2]);
    assert.deepEqual([d.resumen.en_linea.n - antes.en_linea.n, d.resumen.al_recibir.n - antes.al_recibir.n], [2, 1]);
    assert.equal(d.filas[0].cliente, 'Valeria Online Prueba', 'del más reciente al más antiguo');

    // Búsqueda por nombre y filtros
    const mias = await leer('&q=Valeria%20Online');
    assert.equal(mias.total, 4, 'los 4 pedidos online (con el anulado), no la venta del local');
    assert.equal((await leer('&q=Valeria%20Online&tipo=Delivery')).total, 2);
    assert.equal((await leer('&q=Valeria%20Online&pago=recibir')).total, 1);
    assert.equal((await leer(`&q=${recojo}`)).filas.some(f => f.id === recojo), true, 'por N.º de pedido');
    // Otro período: no aparecen
    assert.equal((await admin.get('/api/ventas/online?desde=2001-01-01&hasta=2001-01-31')).datos.total, 0);
    assert.equal((await admin.get('/api/ventas/online?desde=2026-02-31')).status, 400);
    // Sin sesión no
    assert.equal((await ctx.cliente().get('/api/ventas/online')).status, 401);
  });
});
