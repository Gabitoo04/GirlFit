// Tienda dentro de la app del celular: la socia compra con su sesión de Mi cuenta (token de la app), sin volver a
// escribir su DNI ni el código del correo. Precio de socia, delivery al recibir, pago con tarjeta y solo para sus cuentas.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { iniciar } = require('./helpers/entorno');

let ctx, producto;
const vencimiento = () => `12/${String((new Date().getFullYear() + 3) % 100).padStart(2, '0')}`;
const envio = { direccion: 'Av. Los Olivos 123, dpto 401', distrito: 'José Leonardo Ortiz', referencia: 'Frente al parque', celular: '987654321', lat: -12.0, lng: -77.07 };

// La app manda su token en "Authorization: Bearer …" (sin cookies)
function app(token) {
  const pedir = async (metodo, url, cuerpo) => {
    const r = await fetch(ctx.base + url, {
      method: metodo,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo)
    });
    return { status: r.status, datos: await r.json().catch(() => ({})) };
  };
  return { get: (u) => pedir('GET', u), post: (u, c) => pedir('POST', u, c ?? {}) };
}

async function sociaConApp({ conMembresia = true } = {}) {
  const c = await ctx.crearClienta({ conMembresia });
  await ctx.pool.query('UPDATE clientes SET correo = ?, telefono = ? WHERE id = ?', [`tiendaapp.${c.dni}@gmail.com`, '9' + c.dni, c.id]);
  const r = await ctx.entrarMiCuenta(ctx.cliente(), c.dni, { app: true });
  assert.equal(r.status, 200, JSON.stringify(r.datos));
  assert.ok(r.datos.token, 'la app recibe su token');
  return { ...c, celu: app(r.datos.token) };
}

const ventaDe = async (comprobante) => (await ctx.pool.query(
  'SELECT v.*, p.estado AS estado_pago, p.monto FROM ventas v JOIN pagos p ON p.id = v.pago_id WHERE p.comprobante = ?', [comprobante]))[0][0];

before(async () => {
  ctx = await iniciar();
  const [r] = await ctx.pool.query(
    "INSERT INTO productos (nombre, presentacion, categoria, precio, stock, descuento_socias, estado) VALUES (?, 'Pote', 'Suplementos', 100.00, 50, 10, 'Activo')",
    [`Proteína app ${crypto.randomBytes(3).toString('hex')}`]);
  producto = { id: r.insertId };
  const admin = await ctx.cliente().login('admin');
  await admin.put('/api/delivery/config', { activo: true, costo: '10', gratis_desde: '' });
});
after(() => ctx.cerrar());

describe('Tienda de la app', () => {
  it('cotiza con su sesión: precio de socia y envío, sin DNI ni código del correo', async () => {
    const s = await sociaConApp();
    const q = await s.celu.post('/api/publico/mi-cuenta/tienda/cotizar', { cliente_id: s.id, carrito: [{ id: producto.id, cantidad: 2 }], entrega: 'Delivery' });
    assert.equal(q.status, 200, JSON.stringify(q.datos));
    assert.deepEqual([q.datos.socia, q.datos.subtotal, q.datos.envio, q.datos.total], [true, 180, 10, 190]);

    const sinMembresia = await sociaConApp({ conMembresia: false });
    const n = await sinMembresia.celu.post('/api/publico/mi-cuenta/tienda/cotizar', { cliente_id: sinMembresia.id, carrito: [{ id: producto.id, cantidad: 1 }] });
    assert.equal(n.status, 200, JSON.stringify(n.datos));
    assert.deepEqual([n.datos.socia, n.datos.total], [false, 100], 'sin membresía vigente, precio normal');
  });

  it('delivery pagando al recibir: queda a su nombre, Por enviar y con pago Pendiente; un reenvío no lo duplica', async () => {
    const s = await sociaConApp();
    const cuerpo = { cliente_id: s.id, carrito: [{ id: producto.id, cantidad: 1 }], entrega: 'Delivery', envio, contraentrega: true, clave: crypto.randomUUID() };
    const r = await s.celu.post('/api/publico/mi-cuenta/tienda/pedido', cuerpo);
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal(r.datos.monto, 100, '90 con su descuento + 10 de envío');
    const v = await ventaDe(r.datos.comprobante);
    assert.deepEqual([v.cliente_id, v.entrega, v.tipo_entrega, v.estado_pago, Number(v.costo_envio)], [s.id, 'Por enviar', 'Delivery', 'Pendiente', 10]);
    const otra = await s.celu.post('/api/publico/mi-cuenta/tienda/pedido', cuerpo);
    assert.equal(otra.datos.comprobante, r.datos.comprobante, 'misma clave = mismo pedido');
    const pedidos = await s.celu.get(`/api/publico/mi-cuenta/pedidos?cliente=${s.id}`);
    assert.ok(pedidos.datos.some(p => p.id === v.id), 'aparece en Mis pedidos');
  });

  it('recojo pagando con tarjeta: queda Pagado', async () => {
    const s = await sociaConApp();
    const token = (await app().post('/api/publico/pasarela/tokenizar', { metodo: 'Tarjeta', numero: '4111111111111111', vencimiento: vencimiento(), cvv: '123' })).datos.token;
    const r = await s.celu.post('/api/publico/mi-cuenta/tienda/pedido', { cliente_id: s.id, carrito: [{ id: producto.id, cantidad: 1 }], entrega: 'Recojo', token, clave: crypto.randomUUID() });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const v = await ventaDe(r.datos.comprobante);
    assert.deepEqual([v.cliente_id, v.estado_pago, Number(v.monto)], [s.id, 'Pagado', 90]);
  });

  it('el recojo no se puede pagar al recibir (sin tarjeta no se registra)', async () => {
    const s = await sociaConApp();
    const r = await s.celu.post('/api/publico/mi-cuenta/tienda/pedido', { cliente_id: s.id, carrito: [{ id: producto.id, cantidad: 1 }], entrega: 'Recojo', contraentrega: true, clave: crypto.randomUUID() });
    assert.notEqual(r.status, 200);
    const [[{ n }]] = await ctx.pool.query('SELECT COUNT(*) AS n FROM ventas WHERE cliente_id = ?', [s.id]);
    assert.equal(n, 0);
  });

  it('solo compra para sus cuentas, y sin sesión no responde', async () => {
    const s = await sociaConApp();
    const otra = await ctx.crearClienta({ conMembresia: true });
    const ajena = await s.celu.post('/api/publico/mi-cuenta/tienda/cotizar', { cliente_id: otra.id, carrito: [{ id: producto.id, cantidad: 1 }] });
    assert.equal(ajena.status, 401);
    const pedido = await s.celu.post('/api/publico/mi-cuenta/tienda/pedido', { cliente_id: otra.id, carrito: [{ id: producto.id, cantidad: 1 }], entrega: 'Delivery', envio, contraentrega: true, clave: crypto.randomUUID() });
    assert.equal(pedido.status, 401);
    assert.equal((await app().post('/api/publico/mi-cuenta/tienda/cotizar', { carrito: [{ id: producto.id, cantidad: 1 }] })).status, 401);
    assert.equal((await app('token-que-no-existe-0123456789').post('/api/publico/mi-cuenta/tienda/cotizar', { carrito: [{ id: producto.id, cantidad: 1 }] })).status, 401);
  });

  it('la página de pago de la app se sirve con el formulario seguro de la web', async () => {
    const r = await fetch(ctx.base + '/app/pago');
    assert.equal(r.status, 200);
    const html = await r.text();
    assert.match(html, /pagoOnline\.js/);
    assert.match(html, /\/app\/pago\.js/);
    assert.match(r.headers.get('content-security-policy') || '', /mercadopago/, 'con la CSP de la web (permite Mercado Pago)');
    const js = await fetch(ctx.base + '/app/pago.js');
    assert.equal(js.status, 200);
    assert.match(await js.text(), /mi-cuenta\/tienda\/pedido/, 'el código del pago va en un archivo aparte, no en línea');
  });
});
