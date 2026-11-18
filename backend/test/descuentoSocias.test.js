// Descuento para socias (pedido del docente): cada producto tiene su % de 0 a 15; lo recibe solo quien tiene una
// membresÃ­a vigente. Ex socia, membresÃ­a vencida o quien no es clienta: precio normal.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
// Número de operación del comprobante de Yape/Plin (obligatorio en recepción y distinto en cada pago)
const op = () => String(Math.floor(1e7 + Math.random() * 9e7));
const { iniciar } = require('./helpers/entorno');

let ctx, admin, producto;
const productos = [];

before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  const r = await admin.post('/api/productos', { nombre: `Creatina socias ${Date.now()}`, categoria: 'Suplementos', precio: '490.70', stock: 50, descuento_socias: 10 });
  assert.ok([200, 201].includes(r.status), JSON.stringify(r.datos));
  [[producto]] = await ctx.pool.query('SELECT id, precio, descuento_socias FROM productos WHERE id = ?', [r.datos.id]);
  productos.push(producto.id);
});
after(async () => {
  try { await ctx.pool.query("UPDATE productos SET estado = 'Eliminado' WHERE id IN (?)", [productos]); } finally { await ctx.cerrar(); }
});

const cotizar = (clienteId, cantidad = 1) => admin.post('/api/ventas/cotizar', { cliente_id: clienteId, carrito: [{ id: producto.id, cantidad }] });

describe('Descuento para socias', () => {
  it('el % va de 0 a 15', async () => {
    assert.equal(Number(producto.descuento_socias), 10);
    const r = await admin.put(`/api/productos/${producto.id}`, { descuento_socias: 16 });
    assert.equal(r.status, 400);
    assert.match(r.datos.error, /descuento para socias/i);
    assert.equal((await admin.put(`/api/productos/${producto.id}`, { descuento_socias: -1 })).status, 400);
    assert.equal((await admin.put(`/api/productos/${producto.id}`, { descuento_socias: 7.5 })).status, 400);
  });

  it('socia con membresÃ­a vigente: paga con su descuento al cÃ©ntimo (490.70 - 10% = 441.63)', async () => {
    const c = await ctx.crearClienta({ conMembresia: true });
    const q = (await cotizar(c.id, 2)).datos;
    assert.equal(q.socia, true);
    assert.equal(q.lineas[0].precio, 441.63);
    assert.equal(q.total, 883.26);
    assert.equal(q.descuento, 98.14);
    const v = await admin.post('/api/ventas', { cliente_id: c.id, carrito: [{ id: producto.id, cantidad: 2 }], metodo_pago: 'Efectivo' });
    assert.equal(v.status, 200, JSON.stringify(v.datos));
    assert.equal(v.datos.total, 883.26);
    const [[d]] = await ctx.pool.query('SELECT d.precio_unitario, d.subtotal, d.descuento_socia FROM ventas_detalle d JOIN ventas v ON v.id = d.venta_id WHERE v.cliente_id = ?', [c.id]);
    assert.deepEqual([Number(d.precio_unitario), Number(d.subtotal), Number(d.descuento_socia)], [441.63, 883.26, 98.14]);
  });

  it('sin membresÃ­a, o con la membresÃ­a vencida: precio normal (490.70, sin redondear)', async () => {
    const nueva = await ctx.crearClienta();
    let q = (await cotizar(nueva.id)).datos;
    assert.deepEqual([q.socia, q.total, q.descuento], [false, 490.7, 0]);
    const ex = await ctx.crearClienta({ conMembresia: true });
    await ctx.pool.query("UPDATE clientes_membresias SET fecha_inicio = CURDATE() - INTERVAL 60 DAY, fecha_vencimiento = CURDATE() - INTERVAL 1 DAY WHERE cliente_id = ?", [ex.id]);
    q = (await cotizar(ex.id)).datos;
    assert.deepEqual([q.socia, q.total], [false, 490.7]);
    const v = await admin.post('/api/ventas', { cliente_id: ex.id, carrito: [{ id: producto.id, cantidad: 1 }], metodo_pago: 'Yape', operacion: op() });
    assert.equal(v.datos.total, 490.7);
  });

  it('con oferta y descuento, se cobra el menor de los dos (no se suman)', async () => {
    await admin.put(`/api/productos/${producto.id}`, { precio_oferta: '400.00' });
    const c = await ctx.crearClienta({ conMembresia: true });
    assert.equal((await cotizar(c.id)).datos.total, 400);
    await admin.put(`/api/productos/${producto.id}`, { precio_oferta: '' });
  });

  it('en la web, el precio de socia sale solo con el correo verificado y su DNI con su contacto registrado', async () => {
    const c = await ctx.crearClienta({ conMembresia: true });
    const correo = `socia${c.dni}@gmail.com`;
    await ctx.pool.query('UPDATE clientes SET correo = ?, telefono = ? WHERE id = ?', [correo, '987654321', c.id]);
    const web = ctx.cliente();
    const sin = await web.post('/api/publico/pedido/cotizar', { documento: c.dni, correo, telefono: '987654321', carrito: [{ id: producto.id, cantidad: 1 }] });
    assert.equal(sin.status, 403, 'sin verificar el correo no responde');
    await web.post('/api/publico/correo/codigo', { correo });
    const v = await web.post('/api/publico/correo/verificar', { correo, codigo: '123456' }); // cÃ³digo fijo en pruebas
    const q = await web.post('/api/publico/pedido/cotizar', { documento: c.dni, correo, telefono: '987654321', verificacion: v.datos.verificacion, carrito: [{ id: producto.id, cantidad: 1 }] });
    assert.equal(q.status, 200, JSON.stringify(q.datos));
    assert.deepEqual([q.datos.socia, q.datos.total], [true, 441.63]);
  });

  it('nadie compra a nombre de una socia con su DNI y su celular: hace falta el correo que dio en el gimnasio', async () => {
    const c = await ctx.crearClienta({ conMembresia: true });
    await ctx.pool.query('UPDATE clientes SET correo = ?, telefono = ? WHERE id = ?', [`dueña${c.dni}@gmail.com`, '987222333', c.id]);
    const web = ctx.cliente();
    const correo = `impostora${c.dni}@gmail.com`; // su propio correo, verificado
    await web.post('/api/publico/correo/codigo', { correo });
    const verificacion = (await web.post('/api/publico/correo/verificar', { correo, codigo: '123456' })).datos.verificacion;
    const cuerpo = { documento: c.dni, telefono: '987222333', correo, verificacion, carrito: [{ id: producto.id, cantidad: 1 }] };
    const q = await web.post('/api/publico/pedido/cotizar', cuerpo);
    assert.equal(q.status, 409);
    assert.match(q.datos.error, /registrado en el gimnasio con otro correo/);
    const r = await web.post('/api/publico/pedido', { ...cuerpo, entrega: 'Delivery', contraentrega: true, clave: require('crypto').randomUUID(),
      envio: { direccion: 'Av. Los Olivos 123', distrito: 'José Leonardo Ortiz', celular: '987222333', lat: -12.0, lng: -77.07 } });
    assert.equal(r.status, 409);
    const [[{ n }]] = await ctx.pool.query('SELECT COUNT(*) AS n FROM ventas WHERE cliente_id = ?', [c.id]);
    assert.equal(n, 0, 'no quedó ningún pedido a su nombre');
  });

  it('delivery: el descuento de socia no le quita el envío gratis (se mide con el precio normal)', async () => {
    const antes = (await admin.get('/api/delivery/config')).datos;
    await admin.put('/api/delivery/config', { activo: true, costo: '10', gratis_desde: '470' }); // normal 490.70 · socia 441.63
    try {
      const c = await ctx.crearClienta({ conMembresia: true });
      const correo = `sociaenvio${c.dni}@gmail.com`;
      await ctx.pool.query('UPDATE clientes SET correo = ?, telefono = ? WHERE id = ?', [correo, '987654321', c.id]);
      const web = ctx.cliente();
      await web.post('/api/publico/correo/codigo', { correo });
      const verificacion = (await web.post('/api/publico/correo/verificar', { correo, codigo: '123456' })).datos.verificacion;
      const cuerpo = { documento: c.dni, correo, telefono: '987654321', verificacion, carrito: [{ id: producto.id, cantidad: 1 }], entrega: 'Delivery',
        envio: { direccion: 'Av. Los Olivos 123', distrito: 'José Leonardo Ortiz', celular: '987654321', lat: -12.0, lng: -77.07 }, contraentrega: true };
      const q = await web.post('/api/publico/pedido/cotizar', cuerpo);
      assert.deepEqual([q.datos.socia, q.datos.envio, q.datos.total], [true, 0, 441.63]);
      const r = await web.post('/api/publico/pedido', { ...cuerpo, clave: require('crypto').randomUUID() });
      assert.equal(r.status, 200, JSON.stringify(r.datos));
      assert.deepEqual([r.datos.envio, Number(r.datos.monto)], [0, 441.63]);
    } finally { await admin.put('/api/delivery/config', { activo: antes.activo, costo: String(antes.costo), gratis_desde: antes.gratis_desde === null ? '' : String(antes.gratis_desde) }); }
  });
});
