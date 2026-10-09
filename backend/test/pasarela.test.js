// Fase 2: pagos en línea con la pasarela simulada (cobro, rechazo, idempotencia, reembolso y verificación).
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { iniciar } = require('./helpers/entorno');

let ctx, admin, plan;
const clave = () => crypto.randomUUID();
const vencimiento = () => `12/${String((new Date().getFullYear() + 3) % 100).padStart(2, '0')}`;

async function token(numero = '4111111111111111') {
  const r = await admin.post('/api/pasarela/tokenizar', { metodo: 'Tarjeta', numero, vencimiento: vencimiento(), cvv: '123' });
  assert.equal(r.status, 200, JSON.stringify(r.datos));
  return r.datos.token;
}
const transacciones = async (k) => (await ctx.pool.query('SELECT * FROM transacciones_pasarela WHERE clave_idempotencia = ?', [k]))[0];

before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  [[plan]] = await ctx.pool.query("SELECT id, nombre, precio FROM membresias WHERE estado = 'Activo' AND duracion_dias = 30 ORDER BY precio DESC LIMIT 1");
});
after(() => ctx.cerrar());

describe('Pasarela simulada', () => {
  it('informa que está en modo prueba y publica las tarjetas de prueba', async () => {
    const r = await admin.get('/api/pasarela/config');
    assert.equal(r.status, 200);
    assert.equal(r.datos.proveedor, 'simulador');
    assert.equal(r.datos.modo_prueba, true);
    assert.ok(r.datos.datos_prueba.tarjetas.length >= 2);
  });

  it('rechaza tarjetas que no son de prueba y datos inválidos', async () => {
    const real = await admin.post('/api/pasarela/tokenizar', { metodo: 'Tarjeta', numero: '4242424242424242', vencimiento: vencimiento(), cvv: '123' });
    assert.equal(real.status, 400);
    const vencida = await admin.post('/api/pasarela/tokenizar', { metodo: 'Tarjeta', numero: '4111111111111111', vencimiento: '01/20', cvv: '123' });
    assert.equal(vencida.status, 400);
    const yape = await admin.post('/api/pasarela/tokenizar', { metodo: 'Yape', celular: '900000001', codigo: '12' });
    assert.equal(yape.status, 400);
  });

  it('sin sesión no se puede usar', async () => {
    const r = await ctx.cliente().get('/api/pasarela/config');
    assert.equal(r.status, 401);
  });
});

describe('Renovación en línea', () => {
  it('cobra el precio del catálogo y registra el pago como "En línea"', async () => {
    const c = await ctx.crearClienta();
    const k = clave();
    const r = await admin.post('/api/membresias/renovar-online', { cliente_id: c.id, plan_id: plan.id, token: await token(), clave: k, monto: 1 });
    assert.equal(r.status, 201, JSON.stringify(r.datos));
    const [[pago]] = await ctx.pool.query('SELECT monto, metodo_pago, canal, estado FROM pagos WHERE id = ?', [r.datos.pago_id]);
    assert.equal(Number(pago.monto), Number(plan.precio));
    assert.equal(pago.canal, 'En línea');
    assert.equal(pago.metodo_pago, 'Tarjeta');
    const [tx] = await transacciones(k);
    assert.equal(tx.estado, 'Aprobado');
    assert.equal(tx.pago_id, r.datos.pago_id);
    assert.equal(tx.tarjeta_ultimos4, '1111');
    assert.equal(tx.modo_prueba, 1);
  });

  it('reenviar el mismo intento no cobra dos veces', async () => {
    const c = await ctx.crearClienta();
    const k = clave();
    const t = await token();
    const r1 = await admin.post('/api/membresias/renovar-online', { cliente_id: c.id, plan_id: plan.id, token: t, clave: k });
    const r2 = await admin.post('/api/membresias/renovar-online', { cliente_id: c.id, plan_id: plan.id, token: t, clave: k });
    assert.equal(r1.status, 201);
    assert.equal(r2.status, 200);
    assert.equal(r2.datos.repetido, true);
    assert.equal(r2.datos.pago_id, r1.datos.pago_id);
    const [[{ n }]] = await ctx.pool.query('SELECT COUNT(*) n FROM pagos WHERE cliente_id = ?', [c.id]);
    assert.equal(n, 1);
    assert.equal((await transacciones(k)).length, 1);
  });

  it('tarjeta rechazada: no crea pago ni membresía y queda registrado el intento', async () => {
    const c = await ctx.crearClienta();
    const k = clave();
    const r = await admin.post('/api/membresias/renovar-online', { cliente_id: c.id, plan_id: plan.id, token: await token('4000020000000000'), clave: k });
    assert.equal(r.status, 402);
    assert.match(r.datos.error, /fondos insuficientes/i);
    const [[{ n }]] = await ctx.pool.query('SELECT (SELECT COUNT(*) FROM pagos WHERE cliente_id = ?) + (SELECT COUNT(*) FROM clientes_membresias WHERE cliente_id = ?) n', [c.id, c.id]);
    assert.equal(n, 0);
    const [tx] = await transacciones(k);
    assert.equal(tx.estado, 'Rechazado');
    assert.equal(tx.pago_id, null);
  });

  it('un token no sirve dos veces', async () => {
    const c = await ctx.crearClienta();
    const t = await token();
    const r1 = await admin.post('/api/membresias/renovar-online', { cliente_id: c.id, plan_id: plan.id, token: t, clave: clave() });
    const r2 = await admin.post('/api/membresias/renovar-online', { cliente_id: c.id, plan_id: plan.id, token: t, clave: clave() });
    assert.equal(r1.status, 201);
    assert.equal(r2.status, 402);
  });
});

describe('Inscripción en línea', () => {
  it('con Yape de prueba crea clienta, membresía y pago', async () => {
    const dni = String(72000000 + Math.floor(Math.random() * 999999));
    const y = await admin.post('/api/pasarela/tokenizar', { metodo: 'Yape', celular: '900000001', codigo: '123456' });
    const r = await admin.post('/api/inscripcion/online', { documento: dni, nombre: 'Inscrita En Línea', membresia_tipo: plan.nombre, token: y.datos.token, clave: clave() });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const [[pago]] = await ctx.pool.query('SELECT metodo_pago, canal, monto FROM pagos WHERE id = ?', [r.datos.pago_id]);
    assert.equal(pago.metodo_pago, 'Yape');
    assert.equal(pago.canal, 'En línea');
    assert.equal(Number(pago.monto), Number(plan.precio));
  });

  it('si la inscripción falla después de cobrar, reembolsa automáticamente', async () => {
    // El correo ya es de otra clienta activa: solo se detecta dentro de la inscripción (después del cobro)
    const c = await ctx.crearClienta();
    const correo = `repetido${c.id}@girlfit.test`;
    await ctx.pool.query('UPDATE clientes SET correo = ? WHERE id = ?', [correo, c.id]);
    const k = clave();
    const dni = String(73000000 + Math.floor(Math.random() * 999999));
    const r = await admin.post('/api/inscripcion/online', { documento: dni, nombre: 'Duplicada', correo, membresia_tipo: plan.nombre, token: await token(), clave: k });
    assert.equal(r.status, 400);
    assert.equal(r.datos.reembolsado, true);
    assert.match(r.datos.error, /reembolsado/);
    const [tx] = await transacciones(k);
    assert.equal(tx.estado, 'Reembolsado');
    assert.ok(tx.reembolsado_en);
    const [[{ n }]] = await ctx.pool.query('SELECT COUNT(*) n FROM clientes WHERE documento = ?', [dni]);
    assert.equal(n, 0);
  });

  it('DNI de una clienta activa se rechaza antes de cobrar', async () => {
    const c = await ctx.crearClienta();
    const k = clave();
    const r = await admin.post('/api/inscripcion/online', { documento: c.dni, nombre: 'X', membresia_tipo: plan.nombre, token: await token(), clave: k });
    assert.equal(r.status, 400);
    assert.equal((await transacciones(k)).length, 0);
  });
});

describe('Venta de tienda en línea', () => {
  it('cobra el total de la BD, descuenta stock; anular reembolsa y devuelve el stock', async () => {
    const c = await ctx.crearClienta();
    const [[p]] = await ctx.pool.query("SELECT id, precio, stock FROM productos WHERE nombre = 'Proteína de prueba'");
    const k = clave();
    const r = await admin.post('/api/ventas/online', { cliente_id: c.id, carrito: [{ id: p.id, cantidad: 2, precio: 0.01 }], token: await token(), clave: k });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal(r.datos.total, Number(p.precio) * 2);
    const [[pago]] = await ctx.pool.query('SELECT canal, metodo_pago, monto FROM pagos WHERE id = ?', [r.datos.pago_id]);
    assert.equal(pago.canal, 'En línea');
    assert.equal(Number(pago.monto), Number(p.precio) * 2);
    const [[tras]] = await ctx.pool.query('SELECT stock FROM productos WHERE id = ?', [p.id]);
    assert.equal(tras.stock, p.stock - 2);

    const a = await admin.post(`/api/pagos/${r.datos.pago_id}/anular`, { motivo: 'Devolución en línea' });
    assert.equal(a.datos.reembolsado, true);
    const [[final]] = await ctx.pool.query('SELECT stock FROM productos WHERE id = ?', [p.id]);
    assert.equal(final.stock, p.stock);
    assert.equal((await transacciones(k))[0].estado, 'Reembolsado');
  });

  it('sin stock suficiente se rechaza antes de cobrar', async () => {
    const c = await ctx.crearClienta();
    const [[p]] = await ctx.pool.query("SELECT id, stock FROM productos WHERE nombre = 'Proteína de prueba'");
    const k = clave();
    const r = await admin.post('/api/ventas/online', { cliente_id: c.id, carrito: [{ id: p.id, cantidad: p.stock + 1 }], token: await token(), clave: k });
    assert.equal(r.status, 400);
    assert.equal((await transacciones(k)).length, 0);
  });
});

describe('Anulación y verificación en Auditoría', () => {
  it('anular un pago en línea lo reembolsa y la verificación coincide', async () => {
    const c = await ctx.crearClienta();
    const k = clave();
    const r = await admin.post('/api/membresias/renovar-online', { cliente_id: c.id, plan_id: plan.id, token: await token(), clave: k });
    const v1 = await admin.get(`/api/auditoria/pagos/${r.datos.pago_id}/verificar`);
    assert.equal(v1.status, 200);
    assert.equal(v1.datos.coincide, true, JSON.stringify(v1.datos));

    const a = await admin.post(`/api/pagos/${r.datos.pago_id}/anular`, { motivo: 'Clienta desistió' });
    assert.equal(a.status, 200);
    assert.equal(a.datos.reembolsado, true);
    const [tx] = await transacciones(k);
    assert.equal(tx.estado, 'Reembolsado');

    const v2 = await admin.get(`/api/auditoria/pagos/${r.datos.pago_id}/verificar`);
    assert.equal(v2.datos.coincide, true, JSON.stringify(v2.datos));
    assert.equal(v2.datos.pasarela.estado, 'Reembolsado');
  });

  it('detecta diferencias entre el sistema y la pasarela', async () => {
    const c = await ctx.crearClienta();
    const r = await admin.post('/api/membresias/renovar-online', { cliente_id: c.id, plan_id: plan.id, token: await token(), clave: clave() });
    await ctx.pool.query('UPDATE pagos SET monto = monto + 10 WHERE id = ?', [r.datos.pago_id]); // alteración manual en la BD
    const v = await admin.get(`/api/auditoria/pagos/${r.datos.pago_id}/verificar`);
    assert.equal(v.datos.coincide, false);
    assert.match(v.datos.problemas.join(' '), /Monto distinto/);
  });

  it('un pago presencial no se verifica contra la pasarela y la lista de transacciones incluye los rechazos', async () => {
    const c = await ctx.crearClienta();
    const r = await admin.post('/api/membresias/renovar', { cliente_id: c.id, plan_id: plan.id, metodo_pago: 'Efectivo' });
    const v = await admin.get(`/api/auditoria/pagos/${r.datos.pago_id}/verificar`);
    assert.equal(v.datos.aplica, false);
    const t = await admin.get('/api/auditoria/transacciones?estado=Rechazado');
    assert.equal(t.status, 200);
    assert.ok(t.datos.length >= 1);
    assert.ok(t.datos.every(x => x.estado === 'Rechazado'));
  });
});
