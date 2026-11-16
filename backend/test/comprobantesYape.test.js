// Comprobante de Yape: la socia sube desde la app la captura de su pago pendiente y recepción lo aprueba (el pago
// queda Pagado con Yape, su nota de venta y el número de operación) o lo rechaza con el motivo (puede subir otro).
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const { iniciar } = require('./helpers/entorno');

let ctx, admin, captura;
const op = () => String(Math.floor(1e7 + Math.random() * 9e7));

function app(token) {
  const pedir = async (metodo, url, cuerpo, tipo = 'application/json') => {
    const r = await fetch(ctx.base + url, {
      method: metodo,
      headers: { 'content-type': tipo, ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: cuerpo === undefined ? undefined : (Buffer.isBuffer(cuerpo) ? cuerpo : JSON.stringify(cuerpo))
    });
    return { status: r.status, datos: await r.json().catch(() => ({})) };
  };
  return { get: (u) => pedir('GET', u), subir: (u, buf) => pedir('POST', u, buf, 'image/jpeg') };
}

async function sociaConDeuda(monto = '80.00') {
  const c = await ctx.crearClienta({ conMembresia: true });
  const r = await ctx.entrarMiCuenta(ctx.cliente(), c.dni, { app: true });
  const p = await admin.post('/api/pagos', { cliente_id: c.id, concepto: 'Saldo de membresía', monto, metodo_pago: 'Efectivo', estado: 'Pendiente' });
  assert.equal(p.status, 201, JSON.stringify(p.datos));
  return { ...c, celu: app(r.datos.token), pagoId: p.datos.id };
}
const pagoDe = async (id) => (await ctx.pool.query('SELECT estado, metodo_pago, operacion, comprobante FROM pagos WHERE id = ?', [id]))[0][0];
const subirA = (s, numero, buf = captura) => s.celu.subir(`/api/publico/mi-cuenta/pagos/${s.pagoId}/comprobante-yape?cliente=${s.id}&operacion=${numero}`, buf);

before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  captura = await sharp({ create: { width: 500, height: 900, channels: 3, background: { r: 116, g: 40, b: 140 } } }).jpeg().toBuffer();
});
after(() => ctx.cerrar());

describe('Comprobante de Yape desde la app', () => {
  it('el número de Yape del gimnasio se configura en Gestión de Tienda y la app lo lee', async () => {
    assert.equal((await admin.post('/api/config_web', { yape_numero: '12345', yape_titular: 'GIRL FIT' })).status, 400);
    const r = await admin.post('/api/config_web', { yape_numero: '987 654 321', yape_titular: 'GIRL FIT SAC' });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const c = (await app().get('/api/config_web')).datos;
    assert.deepEqual([c.yape_numero, c.yape_titular], ['987654321', 'GIRL FIT SAC']);
  });

  it('sube la captura, recepción la aprueba: el pago queda Pagado con Yape, nota de venta y número de operación', async () => {
    const s = await sociaConDeuda();
    let pagos = (await s.celu.get(`/api/publico/mi-cuenta/pagos?cliente=${s.id}`)).datos.pagos;
    assert.deepEqual(pagos.find(p => p.id === s.pagoId).yape, { puede_subir: true, comprobante: null });

    const numero = op();
    const r = await subirA(s, numero);
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    pagos = (await s.celu.get(`/api/publico/mi-cuenta/pagos?cliente=${s.id}`)).datos.pagos;
    assert.deepEqual(pagos.find(p => p.id === s.pagoId).yape, { puede_subir: false, comprobante: { estado: 'En revisión', motivo: null } });
    assert.equal((await subirA(s, op())).status, 409, 'no envía otro mientras se revisa');

    const lista = (await admin.get('/api/pagos/comprobantes-yape')).datos;
    const mio = lista.find(x => x.id === r.datos.id);
    assert.ok(mio && mio.operacion === numero && mio.monto === 80);
    const img = await fetch(ctx.base + `/api/pagos/comprobantes-yape/${mio.id}/imagen`, { headers: { cookie: admin.cookie() } });
    assert.equal(img.status, 200);
    const [[aviso]] = await ctx.pool.query("SELECT titulo FROM notificaciones WHERE clave = ?", [`comprobante:${mio.id}`]);
    assert.match(aviso.titulo, /subió su comprobante de Yape/);

    const a = await admin.post(`/api/pagos/comprobantes-yape/${mio.id}/aprobar`);
    assert.equal(a.status, 200, JSON.stringify(a.datos));
    const p = await pagoDe(s.pagoId);
    assert.deepEqual([p.estado, p.metodo_pago, p.operacion], ['Pagado', 'Yape', numero]);
    assert.match(p.comprobante, /^NV-/, 'con su nota de venta');
    assert.equal((await admin.post(`/api/pagos/comprobantes-yape/${mio.id}/aprobar`)).status, 409, 'no se aprueba dos veces');
  });

  it('rechazado: la socia ve el motivo y puede subir otro', async () => {
    const s = await sociaConDeuda();
    const r = await subirA(s, op());
    assert.equal((await admin.post(`/api/pagos/comprobantes-yape/${r.datos.id}/rechazar`, { motivo: 'no' })).status, 400, 'pide un motivo claro');
    assert.equal((await admin.post(`/api/pagos/comprobantes-yape/${r.datos.id}/rechazar`, { motivo: 'El monto no coincide con la deuda' })).status, 200);
    const pagos = (await s.celu.get(`/api/publico/mi-cuenta/pagos?cliente=${s.id}`)).datos.pagos;
    assert.deepEqual(pagos.find(p => p.id === s.pagoId).yape, { puede_subir: true, comprobante: { estado: 'Rechazado', motivo: 'El monto no coincide con la deuda' } });
    assert.equal((await pagoDe(s.pagoId)).estado, 'Pendiente');
    assert.equal((await subirA(s, op())).status, 200, 'sube otro');
  });

  it('la misma captura (número de operación) no sirve para dos pagos', async () => {
    const a = await sociaConDeuda();
    const b = await sociaConDeuda();
    const numero = op();
    const r = await subirA(a, numero);
    assert.equal((await subirA(b, numero)).status, 409, 'mientras el otro se revisa');
    await admin.post(`/api/pagos/comprobantes-yape/${r.datos.id}/aprobar`);
    const otra = await subirA(b, numero);
    assert.equal(otra.status, 409, 'ni después de aprobado');
    assert.match(otra.datos.error, /ya se registró/);
  });

  it('solo sus pagos pendientes anotados en el gimnasio; sin número de operación o sin imagen no se envía', async () => {
    const s = await sociaConDeuda();
    const otra = await sociaConDeuda();
    assert.equal((await otra.celu.subir(`/api/publico/mi-cuenta/pagos/${s.pagoId}/comprobante-yape?cliente=${otra.id}&operacion=${op()}`, captura)).status, 404, 'no el pago de otra');
    assert.equal((await subirA(s, '')).status, 400, 'pide el número de operación');
    assert.equal((await subirA(s, op(), Buffer.from('x'.repeat(300)))).status, 400, 'pide una imagen');
    const pagado = await admin.post('/api/pagos', { cliente_id: s.id, concepto: 'Clase suelta', monto: '20.00', metodo_pago: 'Efectivo' });
    assert.equal((await s.celu.subir(`/api/publico/mi-cuenta/pagos/${pagado.datos.id}/comprobante-yape?cliente=${s.id}&operacion=${op()}`, captura)).status, 404, 'un pago ya cobrado no');
    const recepcion = await ctx.cliente().login('admin');
    assert.equal((await app().get('/api/pagos/comprobantes-yape')).status, 401, 'la lista es solo del personal');
    assert.equal((await recepcion.get('/api/pagos/comprobantes-yape')).status, 200);
  });
});
