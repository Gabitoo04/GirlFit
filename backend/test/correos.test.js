// Verificación de correos, comprobantes por correo y recordatorio de pedidos sin recoger.
// Los correos no salen (CORREO_SIMULADO=1): quedan en emailService.enviados.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { iniciar } = require('./helpers/entorno');

let ctx, admin, web, emailService, plan, producto;
const esperar = (ms) => new Promise(r => setTimeout(r, ms));
const correoNuevo = () => `prueba.${crypto.randomBytes(4).toString('hex')}@gmail.com`;
const enviadosA = (correo) => (emailService.enviados || []).filter(e => e.to === correo);
const vencimiento = () => `12/${String((new Date().getFullYear() + 3) % 100).padStart(2, '0')}`;
async function tokenTarjeta() {
  return (await web.post('/api/publico/pasarela/tokenizar', { metodo: 'Tarjeta', numero: '4111111111111111', vencimiento: vencimiento(), cvv: '123' })).datos.token;
}

before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  web = ctx.cliente();
  emailService = require('../src/services/emailService');
  [[plan]] = await ctx.pool.query("SELECT id FROM membresias WHERE estado = 'Activo' AND duracion_dias = 30 LIMIT 1");
  [[producto]] = await ctx.pool.query("SELECT id FROM productos WHERE nombre = 'Proteína de prueba'");
});
after(() => ctx.cerrar());

describe('Código de verificación', () => {
  it('envía el código, rechaza códigos incorrectos y entrega un token con el correcto', async () => {
    const correo = correoNuevo();
    assert.equal((await web.post('/api/publico/correo/codigo', { correo })).status, 200);
    const [mail] = enviadosA(correo);
    assert.match(mail.subject, /123456/);
    const mal = await web.post('/api/publico/correo/verificar', { correo, codigo: '000000' });
    assert.equal(mal.status, 400);
    assert.match(mal.datos.error, /Te quedan 4/);
    const ok = await web.post('/api/publico/correo/verificar', { correo, codigo: '123456' });
    assert.equal(ok.status, 200);
    assert.match(ok.datos.verificacion, /^[0-9a-f]{48}$/);
    const [[fila]] = await ctx.pool.query('SELECT codigo_hash FROM verificaciones_correo WHERE correo = ? ORDER BY id DESC LIMIT 1', [correo]);
    assert.notEqual(fila.codigo_hash, '123456', 'solo se guarda el hash');
  });

  it('no permite pedir otro código antes de un minuto ni más de 5 intentos', async () => {
    const correo = correoNuevo();
    await web.post('/api/publico/correo/codigo', { correo });
    assert.equal((await web.post('/api/publico/correo/codigo', { correo })).status, 429);
    for (let i = 0; i < 5; i++) await web.post('/api/publico/correo/verificar', { correo, codigo: '999999' });
    assert.equal((await web.post('/api/publico/correo/verificar', { correo, codigo: '123456' })).status, 429);
  });

  it('el token de un correo no sirve para otro', async () => {
    const a = correoNuevo(), b = correoNuevo();
    await web.post('/api/publico/correo/codigo', { correo: a });
    const { datos } = await web.post('/api/publico/correo/verificar', { correo: a, codigo: '123456' });
    const r = await web.post('/api/publico/pedido', {
      documento: String(78100000 + Math.floor(Math.random() * 9999)), nombre: 'Token Ajeno', telefono: '911222333', correo: b,
      verificacion: datos.verificacion, carrito: [{ id: producto.id, cantidad: 1 }], token: 'x', clave: crypto.randomUUID()
    });
    assert.equal(r.status, 403);
  });
});

describe('Recepción verifica el correo de una clienta', () => {
  it('envía el código al correo registrado; al editar el correo deja de estar verificado', async () => {
    const c = await ctx.crearClienta();
    const correo = correoNuevo();
    await ctx.pool.query('UPDATE clientes SET correo = ?, telefono = ? WHERE id = ?', [correo, '912345678', c.id]);
    assert.equal((await admin.post(`/api/clientes/${c.id}/correo/codigo`)).status, 200);
    assert.equal((await admin.post(`/api/clientes/${c.id}/correo/verificar`, { codigo: '123456' })).status, 200);
    let [[f]] = await ctx.pool.query('SELECT correo_verificado FROM clientes WHERE id = ?', [c.id]);
    assert.equal(f.correo_verificado, 1);

    const otro = correoNuevo();
    await admin.put(`/api/clientes/${c.id}`, { documento: c.dni, nombre: 'Clienta Prueba', telefono: '912345678', correo: otro });
    [[f]] = await ctx.pool.query('SELECT correo_verificado FROM clientes WHERE id = ?', [c.id]);
    assert.equal(f.correo_verificado, 0);
  });
});

describe('Comprobantes y recordatorios', () => {
  it('la renovación en recepción envía el comprobante si la clienta tiene correo', async () => {
    const c = await ctx.crearClienta();
    const correo = correoNuevo();
    await ctx.pool.query('UPDATE clientes SET correo = ? WHERE id = ?', [correo, c.id]);
    const r = await admin.post('/api/membresias/renovar', { cliente_id: c.id, plan_id: plan.id, metodo_pago: 'Efectivo' });
    await esperar(300);
    const [mail] = enviadosA(correo);
    assert.ok(mail, 'se envió el comprobante');
    assert.match(mail.subject, /Membresía renovada/);
    assert.ok(mail.html.includes(r.datos.comprobante));
  });

  it('el pedido web envía el detalle y, si no se recoge en 3 días, un recordatorio (una sola vez)', async () => {
    const correo = correoNuevo();
    await web.post('/api/publico/correo/codigo', { correo });
    const { datos: v } = await web.post('/api/publico/correo/verificar', { correo, codigo: '123456' });
    const r = await web.post('/api/publico/pedido', {
      documento: String(78200000 + Math.floor(Math.random() * 9999)), nombre: 'Pedido Recordatorio', telefono: '922333444', correo,
      verificacion: v.verificacion, carrito: [{ id: producto.id, cantidad: 1 }], token: await tokenTarjeta(), clave: crypto.randomUUID()
    });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    await esperar(300);
    assert.ok(enviadosA(correo).some(e => /Pedido confirmado/.test(e.subject)), 'se envió el detalle del pedido');
    const [[cli]] = await ctx.pool.query('SELECT c.correo_verificado FROM pagos p JOIN clientes c ON c.id = p.cliente_id WHERE p.comprobante = ?', [r.datos.comprobante]);
    assert.equal(cli.correo_verificado, 1, 'la compradora queda con el correo verificado');

    // Simular 4 días sin recoger
    await ctx.pool.query("UPDATE ventas v JOIN pagos p ON p.id = v.pago_id SET v.fecha_venta = NOW() - INTERVAL 4 DAY WHERE p.comprobante = ?", [r.datos.comprobante]);
    const tareas = require('../src/services/tareasProgramadas');
    process.env.AVISOS_AUTOMATICOS = 'true';
    assert.ok(await tareas.recordarPedidosSinRecoger() >= 1);
    assert.equal(await tareas.recordarPedidosSinRecoger(), 0, 'no se repite');
    assert.ok(enviadosA(correo).some(e => /Tu pedido te espera/.test(e.subject)));
    const lista = await admin.get('/api/ventas/pedidos-web');
    const pedido = lista.datos.find(p => p.comprobante === r.datos.comprobante);
    assert.equal(pedido.dias, 4);
    assert.ok(pedido.recordatorio_en);
  });
});
