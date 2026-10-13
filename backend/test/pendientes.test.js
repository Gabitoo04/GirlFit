// Pagos que la pasarela deja "en revisión" (pasarela simulada): quedan Pendientes sin registrar nada y se
// resuelven con el aviso de Mercado Pago (webhook) o con la revisión periódica.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { iniciar } = require('./helpers/entorno');

let ctx, web, plan, producto, simulador, pendientes;
const TARJETA_PENDIENTE = '4000070000000005';
const clave = () => crypto.randomUUID();
const vencimiento = () => `12/${String((new Date().getFullYear() + 3) % 100).padStart(2, '0')}`;
const dniNuevo = () => String(75000000 + Math.floor(Math.random() * 999999));

async function token(numero = TARJETA_PENDIENTE) {
  const r = await web.post('/api/publico/pasarela/tokenizar', { metodo: 'Tarjeta', numero, vencimiento: vencimiento(), cvv: '123' });
  assert.equal(r.status, 200, JSON.stringify(r.datos));
  return r.datos.token;
}
async function verificar(correo) {
  await web.post('/api/publico/correo/codigo', { correo });
  return (await web.post('/api/publico/correo/verificar', { correo, codigo: '123456' })).datos.verificacion;
}
const transaccion = async (k) => (await ctx.pool.query('SELECT * FROM transacciones_pasarela WHERE clave_idempotencia = ?', [k]))[0][0];
const avisar = (referencia, cabeceras = {}) =>
  fetch(`${ctx.base}/api/publico/webhooks/mercadopago?type=payment&data.id=${referencia}`, { method: 'POST', headers: { 'content-type': 'application/json', ...cabeceras }, body: '{}' })
    .then(async r => ({ status: r.status, datos: await r.json() }));

async function inscripcionPendiente() {
  const k = clave();
  const d = { documento: dniNuevo(), nombre: 'Pendiente Web', telefono: '912345678', correo: `pend${Date.now()}${Math.floor(Math.random() * 1e4)}@gmail.com`, plan_id: plan.id, acepta_terminos: true, fecha_nacimiento: '1995-05-05' };
  d.verificacion = await verificar(d.correo);
  const r = await web.post('/api/publico/inscripcion', { ...d, token: await token(), clave: k });
  return { k, d, r, tx: await transaccion(k) };
}

before(async () => {
  ctx = await iniciar();
  web = ctx.cliente();
  simulador = require('../src/services/pasarela/simulador');
  pendientes = require('../src/services/pagosPendientesService');
  [[plan]] = await ctx.pool.query("SELECT id, nombre, precio FROM membresias WHERE estado = 'Activo' AND duracion_dias = 30 ORDER BY precio DESC LIMIT 1");
  [[producto]] = await ctx.pool.query("SELECT id, precio, stock FROM productos WHERE nombre = 'Proteína de prueba'");
});
after(() => ctx.cerrar());

describe('Pagos en revisión', () => {
  it('inscripción en revisión: aviso 202, nada registrado y el reenvío no vuelve a cobrar', async () => {
    const { k, d, r, tx } = await inscripcionPendiente();
    assert.equal(r.status, 202, JSON.stringify(r.datos));
    assert.equal(r.datos.pendiente, true);
    assert.match(r.datos.mensaje, /revisión/);
    assert.equal(tx.estado, 'Pendiente');
    assert.equal(tx.pendiente_tipo, 'inscripcion');
    assert.equal(JSON.parse(tx.pendiente_datos).datos.documento, d.documento);
    const [[{ n }]] = await ctx.pool.query('SELECT COUNT(*) n FROM clientes WHERE documento = ?', [d.documento]);
    assert.equal(n, 0, 'no se crea la clienta hasta que se apruebe');
    const r2 = await web.post('/api/publico/inscripcion', { ...d, token: 'otro', clave: k });
    assert.equal(r2.status, 202);
    assert.equal((await ctx.pool.query('SELECT COUNT(*) n FROM transacciones_pasarela WHERE clave_idempotencia = ?', [k]))[0][0].n, 1);
  });

  it('Mercado Pago avisa que se aprobó: se registra la clienta con su membresía y el pago en línea', async () => {
    const { k, d, tx } = await inscripcionPendiente();
    simulador.resolverPendiente(tx.referencia, 'Aprobado');
    const aviso = await avisar(tx.referencia);
    assert.equal(aviso.status, 200, JSON.stringify(aviso.datos));
    assert.equal(aviso.datos.estado, 'Aprobado');
    const final = await transaccion(k);
    assert.equal(final.estado, 'Aprobado');
    assert.ok(final.pago_id && final.resuelto_en);
    assert.equal(final.pendiente_datos, null, 'los datos de la compra se borran al resolverse');
    const [[pago]] = await ctx.pool.query('SELECT p.canal, p.monto, c.documento, cm.catalogo_id FROM pagos p JOIN clientes c ON c.id = p.cliente_id JOIN clientes_membresias cm ON cm.id = p.membresia_id WHERE p.id = ?', [final.pago_id]);
    assert.equal(pago.canal, 'En línea');
    assert.equal(pago.documento, d.documento);
    assert.equal(Number(pago.monto), Number(tx.monto));
    assert.equal(pago.catalogo_id, plan.id);
    // Un segundo aviso del mismo pago no registra dos veces
    assert.equal((await avisar(tx.referencia)).datos.ignorado, true);
    // Y si la clienta reenvía su formulario, recibe el resultado ya pagado
    const r = await web.post('/api/publico/inscripcion', { ...d, token: 'x', clave: k });
    assert.equal(r.status, 200);
    assert.equal(r.datos.repetido, true);
  });

  it('rechazado después: la revisión periódica lo marca Rechazado y no registra nada', async () => {
    const { k, d, tx } = await inscripcionPendiente();
    simulador.resolverPendiente(tx.referencia, 'Rechazado');
    assert.ok(await pendientes.revisarPendientes() >= 1);
    assert.equal((await transaccion(k)).estado, 'Rechazado');
    assert.equal((await ctx.pool.query('SELECT COUNT(*) n FROM clientes WHERE documento = ?', [d.documento]))[0][0].n, 0);
  });

  it('pedido aprobado pero el precio cambió mientras estaba en revisión: se reembolsa', async () => {
    const k = clave();
    const correo = `pedido${Date.now()}@gmail.com`;
    const r = await web.post('/api/publico/pedido', {
      documento: dniNuevo(), nombre: 'Compradora Pendiente', telefono: '987654321', correo, verificacion: await verificar(correo),
      carrito: [{ id: producto.id, cantidad: 1 }], token: await token(), clave: k });
    assert.equal(r.status, 202, JSON.stringify(r.datos));
    const tx = await transaccion(k);
    await ctx.pool.query('UPDATE productos SET precio = precio + 10 WHERE id = ?', [producto.id]);
    try {
      simulador.resolverPendiente(tx.referencia, 'Aprobado');
      assert.equal((await avisar(tx.referencia)).datos.estado, 'Reembolsado');
    } finally {
      await ctx.pool.query('UPDATE productos SET precio = ? WHERE id = ?', [producto.precio, producto.id]);
    }
    const final = await transaccion(k);
    assert.equal(final.estado, 'Reembolsado');
    assert.match(final.mensaje, /precio cambió/);
    assert.equal(final.pago_id, null);
    assert.equal((await simulador.consultarCargo(tx.referencia)).estado, 'Reembolsado', 'el dinero se devolvió en la pasarela');
  });

  it('sigue en revisión pasado el plazo: se cancela en la pasarela', async () => {
    const { k, tx } = await inscripcionPendiente();
    await ctx.pool.query('UPDATE transacciones_pasarela SET creado_en = NOW() - INTERVAL 3 DAY WHERE id = ?', [tx.id]);
    await pendientes.revisarPendientes();
    assert.equal((await transaccion(k)).estado, 'Rechazado');
    assert.equal((await simulador.consultarCargo(tx.referencia)).estado, 'Rechazado');
  });

  it('seguridad: si la pasarela aprueba un pago que el sistema dio por rechazado, se reembolsa solo', async () => {
    const { k, tx } = await inscripcionPendiente();
    await ctx.pool.query("UPDATE transacciones_pasarela SET estado = 'Rechazado' WHERE id = ?", [tx.id]);
    simulador.resolverPendiente(tx.referencia, 'Aprobado');
    assert.equal((await avisar(tx.referencia)).datos.estado, 'Reembolsado');
    assert.equal((await transaccion(k)).estado, 'Reembolsado');
  });

  it('el aviso exige la firma de Mercado Pago cuando hay clave secreta, e ignora pagos ajenos', async () => {
    assert.equal((await avisar('999999999')).datos.ignorado, true);
    process.env.MP_WEBHOOK_SECRET = 'secreto-de-prueba';
    try {
      assert.equal((await avisar('999999999')).status, 401, 'sin firma');
      const ts = String(Math.floor(Date.now() / 1000));
      const v1 = crypto.createHmac('sha256', 'secreto-de-prueba').update(`id:999999999;request-id:req-9;ts:${ts};`).digest('hex');
      const firmado = await avisar('999999999', { 'x-signature': `ts=${ts},v1=${v1}`, 'x-request-id': 'req-9' });
      assert.equal(firmado.status, 200);
      assert.equal(firmado.datos.ignorado, true);
    } finally {
      delete process.env.MP_WEBHOOK_SECRET;
    }
  });
});
