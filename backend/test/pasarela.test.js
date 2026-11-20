// Pagos en línea desde la página web (API pública, pasarela simulada): planes, productos,
// inscripción, renovación, tienda "por recoger", idempotencia, reembolso y verificación en Auditoría.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { iniciar } = require('./helpers/entorno');

let ctx, admin, web, plan, producto;
const clave = () => crypto.randomUUID();
const vencimiento = () => `12/${String((new Date().getFullYear() + 3) % 100).padStart(2, '0')}`;
const dniNuevo = () => String(76000000 + Math.floor(Math.random() * 999999));

async function token(numero = '4111111111111111') {
  const r = await web.post('/api/publico/pasarela/tokenizar', { metodo: 'Tarjeta', numero, vencimiento: vencimiento(), cvv: '123' });
  assert.equal(r.status, 200, JSON.stringify(r.datos));
  return r.datos.token;
}
// Verifica un correo con el código fijo de pruebas y devuelve el token
async function verificar(correo) {
  const e = await web.post('/api/publico/correo/codigo', { correo });
  assert.equal(e.status, 200, JSON.stringify(e.datos));
  const v = await web.post('/api/publico/correo/verificar', { correo, codigo: '123456' });
  assert.equal(v.status, 200, JSON.stringify(v.datos));
  return v.datos.verificacion;
}
const transacciones = async (k) => (await ctx.pool.query('SELECT * FROM transacciones_pasarela WHERE clave_idempotencia = ?', [k]))[0];
async function socia({ conMembresia = false } = {}) {
  const c = await ctx.crearClienta({ conMembresia });
  const celular = '9' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
  await ctx.pool.query('UPDATE clientes SET telefono = ?, correo = ? WHERE id = ?', [celular, `socia${c.id}@gmail.com`, c.id]);
  return { ...c, celular, correo: `socia${c.id}@gmail.com` };
}

before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  web = ctx.cliente(); // visitante sin sesión
  [[plan]] = await ctx.pool.query("SELECT id, nombre, precio FROM membresias WHERE estado = 'Activo' AND duracion_dias = 30 ORDER BY precio DESC LIMIT 1");
  [[producto]] = await ctx.pool.query("SELECT id, precio, stock FROM productos WHERE nombre = 'Proteína de prueba'");
});
after(() => ctx.cerrar());

describe('Catálogo público', () => {
  it('planes y productos activos sin iniciar sesión (sin datos internos)', async () => {
    const p = await web.get('/api/publico/planes');
    assert.equal(p.status, 200);
    assert.ok(p.datos.some(x => x.id === plan.id));
    const pr = await web.get('/api/publico/productos');
    assert.equal(pr.status, 200);
    const prot = pr.datos.find(x => x.id === producto.id);
    assert.ok(prot);
    assert.ok(prot.stock <= 20, 'no publica el inventario exacto');
    assert.equal(prot.estado, undefined);
  });

  it('la pasarela informa modo prueba; tarjetas reales rechazadas', async () => {
    const c = await web.get('/api/publico/pasarela/config');
    assert.equal(c.datos.proveedor, 'simulador');
    assert.equal(c.datos.modo_prueba, true);
    const real = await web.post('/api/publico/pasarela/tokenizar', { metodo: 'Tarjeta', numero: '4242424242424242', vencimiento: vencimiento(), cvv: '123' });
    assert.equal(real.status, 400);
  });

  it('el sistema interno ya no cobra en línea', async () => {
    for (const url of ['/api/membresias/renovar-online', '/api/inscripcion/online', '/api/ventas/online']) {
      const r = await admin.post(url, {});
      assert.ok([404, 405].includes(r.status) || (r.status === 400 && url.includes('ventas')), `${url} -> ${r.status}`);
    }
    assert.equal((await admin.get('/api/pasarela/config')).status, 404);
  });
});

describe('Sin PASARELA en el .env (falla cerrado)', () => {
  // Antes caía al simulador y aceptaba tarjetas de prueba como pagos reales
  async function sinPasarela(fn) {
    const antes = process.env.PASARELA;
    delete process.env.PASARELA;
    try { await fn(); } finally { process.env.PASARELA = antes; }
  }

  it('la web no ofrece pagar ni tokeniza', () => sinPasarela(async () => {
    const c = await web.get('/api/publico/pasarela/config');
    assert.equal(c.status, 503);
    assert.match(c.datos.error, /no están disponibles/);
    const t = await web.post('/api/publico/pasarela/tokenizar', { metodo: 'Tarjeta', numero: '4111111111111111', vencimiento: vencimiento(), cvv: '123' });
    assert.equal(t.status, 503);
  }));

  it('una inscripción con token no cobra ni registra nada', async () => {
    const tk = await token(); // obtenido mientras la pasarela sí estaba configurada
    const correo = `sinpasarela${Date.now()}@gmail.com`;
    const verificacion = await verificar(correo);
    const k = clave(), documento = dniNuevo();
    await sinPasarela(async () => {
      const r = await web.post('/api/publico/inscripcion', { documento, nombre: 'Sin Pasarela', telefono: '912345678', correo, verificacion, plan_id: plan.id, acepta_terminos: true, fecha_nacimiento: '1995-05-05', token: tk, clave: k });
      assert.equal(r.status, 503, JSON.stringify(r.datos));
    });
    assert.equal((await transacciones(k)).length, 0, 'no queda ninguna transacción');
    const [clientas] = await ctx.pool.query('SELECT id FROM clientes WHERE documento = ?', [documento]);
    assert.equal(clientas.length, 0, 'no se crea la clienta');
  });

  it('al arrancar avisa si los pagos están desactivados o en modo prueba', () => {
    const { verificarEnv } = require('../src/config/verificarEnv');
    const antes = { PASARELA: process.env.PASARELA, MP_ACCESS_TOKEN: process.env.MP_ACCESS_TOKEN };
    try {
      delete process.env.PASARELA;
      assert.ok(verificarEnv().some(a => /Sin PASARELA/.test(a)));
      process.env.PASARELA = 'simulador';
      assert.ok(verificarEnv().some(a => /simulador/.test(a)));
      process.env.PASARELA = 'mercadopago'; process.env.MP_ACCESS_TOKEN = 'TEST-123';
      assert.ok(verificarEnv().some(a => /credenciales de PRUEBA/.test(a)));
      process.env.MP_ACCESS_TOKEN = 'APP_USR-123';
      assert.ok(!verificarEnv().some(a => /PASARELA|PRUEBA/.test(a)), 'credenciales reales: sin aviso');
    } finally {
      process.env.PASARELA = antes.PASARELA;
      if (antes.MP_ACCESS_TOKEN === undefined) delete process.env.MP_ACCESS_TOKEN; else process.env.MP_ACCESS_TOKEN = antes.MP_ACCESS_TOKEN;
    }
  });
});

describe('Inscripción web', () => {
  const datos = () => ({ documento: dniNuevo(), nombre: 'Nueva Web', telefono: '912345678', correo: `nueva${Date.now()}@gmail.com`, plan_id: plan.id, acepta_terminos: true, fecha_nacimiento: '1995-05-05' });

  it('cobra el precio del catálogo y crea clienta + membresía + pago "En línea" (Página web)', async () => {
    const k = clave();
    const d = datos();
    d.verificacion = await verificar(d.correo);
    const r = await web.post('/api/publico/inscripcion', { ...d, token: await token(), clave: k, monto: 1 });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.match(r.datos.comprobante, /^NV-/);
    assert.equal(r.datos.monto, Number(plan.precio));
    const [[pago]] = await ctx.pool.query('SELECT p.canal, p.registrado_por, c.documento, c.consentimiento_biometrico FROM pagos p JOIN clientes c ON c.id = p.cliente_id WHERE p.comprobante = ?', [r.datos.comprobante]);
    assert.equal(pago.canal, 'En línea');
    assert.equal(pago.registrado_por, null);
    assert.equal(pago.documento, d.documento);
    assert.equal(pago.consentimiento_biometrico, 0, 'la biometría se autoriza en recepción');
    const [tx] = await transacciones(k);
    assert.equal(tx.estado, 'Aprobado');
    // Reenviar el mismo intento no cobra dos veces
    const r2 = await web.post('/api/publico/inscripcion', { ...d, token: await token(), clave: k });
    assert.equal(r2.datos.repetido, true);
    assert.equal((await transacciones(k)).length, 1);
  });

  it('DNI de una socia activa: se rechaza antes de cobrar y sugiere renovar (recién con el correo verificado)', async () => {
    const s = await socia();
    const k = clave();
    const sinVerificar = await web.post('/api/publico/inscripcion', { ...datos(), documento: s.dni, token: await token(), clave: clave() });
    assert.equal(sinVerificar.status, 403, 'sin correo verificado no se revela que es socia');
    const d = datos();
    const r = await web.post('/api/publico/inscripcion', { ...d, documento: s.dni, verificacion: await verificar(d.correo), token: await token(), clave: k });
    assert.equal(r.status, 400);
    assert.match(r.datos.error, /renovar/);
    assert.equal((await transacciones(k)).length, 0);
  });

  it('exige aceptar términos, celular y correo válidos', async () => {
    assert.equal((await web.post('/api/publico/inscripcion', { ...datos(), acepta_terminos: false, token: 'x', clave: clave() })).status, 400);
    assert.equal((await web.post('/api/publico/inscripcion', { ...datos(), telefono: '', token: 'x', clave: clave() })).status, 400);
    assert.equal((await web.post('/api/publico/inscripcion', { ...datos(), correo: 'malo@x', token: 'x', clave: clave() })).status, 400);
  });

  it('sin verificar el correo no se cobra', async () => {
    const k = clave();
    const r = await web.post('/api/publico/inscripcion', { ...datos(), token: await token(), clave: k });
    assert.equal(r.status, 403);
    assert.equal(r.datos.requiere_verificacion, true);
    assert.equal((await transacciones(k)).length, 0);
  });

  it('tarjeta rechazada: 402 y no crea nada', async () => {
    const d = datos();
    d.verificacion = await verificar(d.correo);
    const r = await web.post('/api/publico/inscripcion', { ...d, token: await token('4000020000000000'), clave: clave() });
    assert.equal(r.status, 402);
    const [[{ n }]] = await ctx.pool.query('SELECT COUNT(*) n FROM clientes WHERE documento = ?', [d.documento]);
    assert.equal(n, 0);
  });
});

describe('Renovación web', () => {
  it('identifica a la socia con DNI + celular o correo, sin revelar datos a quien no coincide', async () => {
    const s = await socia({ conMembresia: true });
    const ok = await web.post('/api/publico/socia', { documento: s.dni, contacto: s.celular });
    assert.equal(ok.status, 200);
    assert.match(ok.datos.nombre, /^Clienta P\.$/);
    assert.ok(ok.datos.membresia);
    assert.equal((await web.post('/api/publico/socia', { documento: s.dni, contacto: s.correo.toUpperCase() })).status, 200);
    const mal = await web.post('/api/publico/socia', { documento: s.dni, contacto: '999999999' });
    const inexistente = await web.post('/api/publico/socia', { documento: '70000001', contacto: '999999999' });
    assert.equal(mal.status, 404);
    assert.equal(inexistente.datos.error, mal.datos.error, 'mismo mensaje: no revela si el DNI existe');
  });

  it('renueva continuando tras la vigente; anular reembolsa y Auditoría coincide', async () => {
    const s = await socia({ conMembresia: true });
    const k = clave();
    const r = await web.post('/api/publico/renovacion', { documento: s.dni, contacto: s.celular, plan_id: plan.id, token: await token(), clave: k });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const [[esperado]] = await ctx.pool.query("SELECT DATE_FORMAT(CURDATE() + INTERVAL 31 DAY, '%Y-%m-%d') d");
    assert.equal(r.datos.inicio, esperado.d);

    const [tx] = await transacciones(k);
    const v = await admin.get(`/api/auditoria/pagos/${tx.pago_id}/verificar`);
    assert.equal(v.datos.coincide, true, JSON.stringify(v.datos));
    const pagos = await admin.get('/api/auditoria/pagos');
    assert.equal(pagos.datos.filas.find(p => p.id === tx.pago_id).registrado_por, 'Página web');

    const a = await admin.post(`/api/pagos/${tx.pago_id}/anular`, { pin: require('./helpers/pin')(), motivo: 'La socia desistió' });
    assert.equal(a.datos.reembolsado, true);
    assert.equal((await transacciones(k))[0].estado, 'Reembolsado');
    assert.equal((await admin.get(`/api/auditoria/pagos/${tx.pago_id}/verificar`)).datos.coincide, true);
  });

  it('desde Mi cuenta: renueva con su sesión (sin DNI), solo sus cuentas; sin sesión no cobra', async () => {
    const s = await socia({ conMembresia: true });
    const cuenta = ctx.cliente();
    assert.equal((await ctx.entrarMiCuenta(cuenta, s.dni)).status, 200);
    const sinSesion = await ctx.cliente().post('/api/publico/mi-cuenta/renovar', { cliente_id: s.id, plan_id: plan.id, token: await token(), clave: clave() });
    assert.equal(sinSesion.status, 401);
    const otra = await socia();
    const ajena = await cuenta.post('/api/publico/mi-cuenta/renovar', { cliente_id: otra.id, plan_id: plan.id, token: await token(), clave: clave() });
    assert.equal(ajena.status, 401, 'no renueva una cuenta que no es suya');
    const k = clave();
    const r = await cuenta.post('/api/publico/mi-cuenta/renovar', { cliente_id: s.id, plan_id: plan.id, token: await token(), clave: k });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const [[esperado]] = await ctx.pool.query("SELECT DATE_FORMAT(CURDATE() + INTERVAL 31 DAY, '%Y-%m-%d') d");
    assert.equal(r.datos.inicio, esperado.d, 'empieza al terminar la vigente');
    const [tx] = await transacciones(k);
    const [[pago]] = await ctx.pool.query('SELECT cliente_id, canal, estado FROM pagos WHERE id = ?', [tx.pago_id]);
    assert.deepEqual([pago.cliente_id, pago.canal, pago.estado], [s.id, 'En línea', 'Pagado']);
    const repetido = await cuenta.post('/api/publico/mi-cuenta/renovar', { cliente_id: s.id, plan_id: plan.id, token: await token(), clave: k });
    assert.equal(repetido.datos.comprobante, r.datos.comprobante, 'la misma clave no cobra dos veces');
  });

  it('con datos que no coinciden no cobra', async () => {
    const s = await socia();
    const k = clave();
    const r = await web.post('/api/publico/renovacion', { documento: s.dni, contacto: '911111111', plan_id: plan.id, token: await token(), clave: k });
    assert.equal(r.status, 404);
    assert.equal((await transacciones(k)).length, 0);
  });
});

describe('Tienda web', () => {
  it('visitante nueva: se registra, paga, descuenta stock y queda "Por recoger"; recepción entrega', async () => {
    const d = { documento: dniNuevo(), nombre: 'Compradora Web', telefono: '923456789', correo: `compra${Date.now()}@gmail.com` };
    const [[antes]] = await ctx.pool.query('SELECT stock FROM productos WHERE id = ?', [producto.id]);
    const r = await web.post('/api/publico/pedido', { ...d, verificacion: await verificar(d.correo), carrito: [{ id: producto.id, cantidad: 2, precio: 0.01 }], token: await token(), clave: clave() });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal(r.datos.monto, Number(producto.precio) * 2);
    const [[tras]] = await ctx.pool.query('SELECT stock FROM productos WHERE id = ?', [producto.id]);
    assert.equal(tras.stock, antes.stock - 2);

    const pendientes = await admin.get('/api/ventas/pedidos-web');
    const pedido = pendientes.datos.find(p => p.comprobante === r.datos.comprobante);
    assert.ok(pedido, 'aparece en pedidos web');
    assert.equal(pedido.entrega, 'Por recoger');
    assert.equal(pedido.documento, d.documento);
    assert.equal((await admin.post(`/api/ventas/${pedido.id}/entregar`)).status, 200);
    assert.equal((await admin.post(`/api/ventas/${pedido.id}/entregar`)).status, 409, 'no se entrega dos veces');
  });

  it('socia existente: debe usar el correo que dio en el gimnasio (su celular no basta)', async () => {
    const s = await socia();
    const carrito = [{ id: producto.id, cantidad: 1 }];
    const otra = `otra${Date.now()}@gmail.com`;
    const mal = await web.post('/api/publico/pedido', { documento: s.dni, nombre: 'Otra Persona', telefono: s.celular, correo: otra, verificacion: await verificar(otra), carrito, token: await token(), clave: clave() });
    assert.equal(mal.status, 409, 'con su celular pero otro correo no compra a su nombre');
    const ok = await web.post('/api/publico/pedido', { documento: s.dni, nombre: 'Clienta Prueba', telefono: s.celular, correo: s.correo, verificacion: await verificar(s.correo), carrito, token: await token(), clave: clave() });
    assert.equal(ok.status, 200, JSON.stringify(ok.datos));
  });

  it('sin stock suficiente o carrito vacío: no cobra', async () => {
    const d = { documento: dniNuevo(), nombre: 'Sin Stock', telefono: '945678901', correo: `sinstock${Date.now()}@gmail.com` };
    const [[p]] = await ctx.pool.query('SELECT stock FROM productos WHERE id = ?', [producto.id]);
    const k = clave();
    assert.equal((await web.post('/api/publico/pedido', { ...d, verificacion: await verificar(d.correo), carrito: [{ id: producto.id, cantidad: p.stock + 1 }], token: await token(), clave: k })).status, 400);
    assert.equal((await transacciones(k)).length, 0);
    assert.equal((await web.post('/api/publico/pedido', { ...d, carrito: [], token: 'x', clave: clave() })).status, 400);
    // Carrito mal armado (sin id de producto): error claro, no un error interno
    const otro = `malarmado${Date.now()}@gmail.com`;
    assert.equal((await web.post('/api/publico/pedido', { ...d, correo: otro, verificacion: await verificar(otro), carrito: [{ producto_id: producto.id, cantidad: 1 }], token: 'x', clave: clave() })).status, 400);
  });

  it('anular un pedido web devuelve el stock y reembolsa', async () => {
    const d = { documento: dniNuevo(), nombre: 'Devuelve Pedido', telefono: '956789012', correo: `devuelve${Date.now()}@gmail.com` };
    const [[antes]] = await ctx.pool.query('SELECT stock FROM productos WHERE id = ?', [producto.id]);
    const k = clave();
    const r = await web.post('/api/publico/pedido', { ...d, verificacion: await verificar(d.correo), carrito: [{ id: producto.id, cantidad: 1 }], token: await token(), clave: k });
    const [tx] = await transacciones(k);
    const a = await admin.post(`/api/pagos/${tx.pago_id}/anular`, { pin: require('./helpers/pin')(), motivo: 'Pedido no recogido' });
    assert.equal(a.datos.reembolsado, true);
    const [[final]] = await ctx.pool.query('SELECT stock FROM productos WHERE id = ?', [producto.id]);
    assert.equal(final.stock, antes.stock);
    const pend = await admin.get('/api/ventas/pedidos-web');
    assert.ok(!pend.datos.some(p => p.comprobante === r.datos.comprobante && p.entrega === 'Por recoger'), 'un pedido anulado no queda por recoger');
  });
});
