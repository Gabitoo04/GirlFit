// Culqi e Izipay: adaptadores preparados para migrar (aún no activos). Se prueban con respuestas simuladas
// de sus API: no usan internet ni credenciales reales. Falta probarlos contra las cuentas de prueba reales.
const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');

let fetchOriginal, llamadas, respuestas;
const responder = (status, cuerpo) => respuestas.push({ status, cuerpo });
const cargar = (nombre) => {
  delete require.cache[require.resolve(`../src/services/pasarela/${nombre}`)];
  return require(`../src/services/pasarela/${nombre}`);
};

beforeEach(() => {
  fetchOriginal = global.fetch;
  llamadas = []; respuestas = [];
  global.fetch = async (url, opciones = {}) => {
    llamadas.push({ url, metodo: opciones.method, headers: opciones.headers, cuerpo: opciones.body ? JSON.parse(opciones.body) : null });
    const r = respuestas.shift() || { status: 500, cuerpo: {} };
    return { status: r.status, json: async () => r.cuerpo };
  };
});
afterEach(() => { global.fetch = fetchOriginal; });

describe('Pasarelas preparadas', () => {
  it('no se pueden activar todavía: PASARELA=culqi o izipay avisa en vez de cobrar', () => {
    const { obtenerPasarela } = require('../src/services/pasarela');
    const antes = process.env.PASARELA;
    try {
      for (const nombre of ['culqi', 'izipay']) {
        process.env.PASARELA = nombre;
        assert.throws(() => obtenerPasarela(), /preparada pero aún no activada/);
      }
    } finally { process.env.PASARELA = antes; }
  });
});

describe('Culqi', () => {
  let culqi;
  beforeEach(() => { process.env.CULQI_SECRET_KEY = 'sk_test_abc'; culqi = cargar('culqi'); });

  it('cobro aprobado: monto en céntimos, token y llave secreta; devuelve marca y últimos 4', async () => {
    responder(201, { object: 'charge', id: 'chr_test_1', outcome: { type: 'venta_exitosa', code: 'AUT0000' }, source: { last_four: '1111', iin: { card_brand: 'Visa' } } });
    const r = await culqi.crearCargo({ token: 'tkn_test_1', monto: 89.9, descripcion: 'Membresía', idempotencia: 'clave-1', email: 'a@b.pe' });
    assert.equal(r.aprobado, true);
    assert.equal(r.referencia, 'chr_test_1');
    assert.equal(r.marca, 'Visa');
    assert.equal(r.ultimos4, '1111');
    const [l] = llamadas;
    assert.match(l.url, /\/v2\/charges$/);
    assert.equal(l.headers.Authorization, 'Bearer sk_test_abc');
    assert.equal(l.cuerpo.amount, 8990);
    assert.equal(l.cuerpo.currency_code, 'PEN');
    assert.equal(l.cuerpo.source_id, 'tkn_test_1');
    assert.equal(culqi.modoPrueba, true);
  });

  it('rechazo por fondos: mensaje en español y sin referencia', async () => {
    responder(402, { object: 'error', type: 'card_error', decline_code: 'insufficient_funds', user_message: 'Su tarjeta no tiene fondos suficientes.' });
    const r = await culqi.crearCargo({ token: 'tkn', monto: 50, idempotencia: 'k', email: 'a@b.pe' });
    assert.equal(r.aprobado, false);
    assert.equal(r.referencia, null);
    assert.match(r.mensaje, /Fondos insuficientes/);
  });

  it('Yape: token ype_ se registra como Yape', async () => {
    responder(201, { object: 'charge', id: 'chr_test_2', outcome: { type: 'venta_exitosa' }, source: {} });
    const r = await culqi.crearCargo({ token: 'ype_test_1', monto: 20, idempotencia: 'k', email: 'a@b.pe' });
    assert.equal(r.metodo, 'Yape');
    assert.equal(r.marca, 'Yape');
  });

  it('llave rechazada (401): error de configuración, no rechazo de la clienta', async () => {
    responder(401, {});
    await assert.rejects(culqi.crearCargo({ token: 't', monto: 1, idempotencia: 'k', email: 'a@b.pe' }), /CULQI_SECRET_KEY/);
  });

  it('reembolso: consulta el monto y devuelve el total', async () => {
    responder(200, { id: 'chr_1', amount: 8990, amount_refunded: 0, outcome: { type: 'venta_exitosa' } });
    responder(201, { object: 'refund', id: 'ref_1' });
    assert.deepEqual(await culqi.reembolsar('chr_1'), { ok: true });
    assert.deepEqual(llamadas[1].cuerpo, { amount: 8990, charge_id: 'chr_1', reason: 'solicitud_comprador' });
    responder(200, { id: 'chr_1', amount: 8990, amount_refunded: 8990, outcome: { type: 'venta_exitosa' } });
    assert.equal((await culqi.consultarCargo('chr_1')).estado, 'Reembolsado');
  });

  it('sin llave avisa qué falta configurar', async () => {
    process.env.CULQI_SECRET_KEY = '';
    await assert.rejects(cargar('culqi').crearCargo({ token: 't', monto: 1, idempotencia: 'k', email: 'a@b.pe' }), /CULQI_SECRET_KEY/);
  });

  it('llave de producción (sk_live_) sale de modo prueba', () => {
    process.env.CULQI_SECRET_KEY = 'sk_live_xyz';
    assert.equal(cargar('culqi').modoPrueba, false);
  });
});

describe('Izipay', () => {
  let izipay;
  const HMAC = 'clave-hmac-de-prueba';
  const firmar = (texto) => crypto.createHmac('sha256', HMAC).update(texto).digest('hex');
  const respuesta = (cambios = {}) => JSON.stringify({
    orderStatus: 'PAID',
    orderDetails: { orderId: 'clave-iz-1', orderTotalAmount: 12000 },
    transactions: [{ uuid: 'uuid-123', detailedStatus: 'AUTHORISED', transactionDetails: { cardDetails: { effectiveBrand: 'VISA', pan: '497010XXXXXX0055' } } }],
    ...cambios
  });
  beforeEach(() => {
    Object.assign(process.env, { IZIPAY_USUARIO: '12345678', IZIPAY_CLAVE: 'testpassword_abc', IZIPAY_CLAVE_HMAC: HMAC });
    izipay = cargar('izipay');
  });

  it('prepara el pago con el monto que fija el servidor (céntimos) y credenciales Basic', async () => {
    responder(200, { status: 'SUCCESS', answer: { formToken: 'ft-1' } });
    assert.deepEqual(await izipay.prepararPago({ monto: 120, email: 'a@b.pe', idempotencia: 'clave-iz-1' }), { formToken: 'ft-1' });
    const [l] = llamadas;
    assert.match(l.url, /\/Charge\/CreatePayment$/);
    assert.equal(l.headers.Authorization, 'Basic ' + Buffer.from('12345678:testpassword_abc').toString('base64'));
    assert.deepEqual(l.cuerpo, { amount: 12000, currency: 'PEN', orderId: 'clave-iz-1', customer: { email: 'a@b.pe' } });
  });

  it('pago aprobado con firma válida: referencia, marca y últimos 4', async () => {
    const texto = respuesta();
    const r = await izipay.crearCargo({ token: texto, monto: 120, idempotencia: 'clave-iz-1', pago: { kr_hash: firmar(texto) } });
    assert.equal(r.aprobado, true);
    assert.equal(r.referencia, 'uuid-123');
    assert.equal(r.marca, 'Visa');
    assert.equal(r.ultimos4, '0055');
  });

  it('respuesta alterada (firma que no coincide): no se da por pagado', async () => {
    const texto = respuesta();
    await assert.rejects(izipay.crearCargo({ token: texto.replace('12000', '100'), monto: 120, idempotencia: 'clave-iz-1', pago: { kr_hash: firmar(texto) } }), /firma válida/);
  });

  it('monto u orden distintos a los de la compra: no se registra', async () => {
    const otraOrden = respuesta({ orderDetails: { orderId: 'otra', orderTotalAmount: 12000 } });
    await assert.rejects(izipay.crearCargo({ token: otraOrden, monto: 120, idempotencia: 'clave-iz-1', pago: { kr_hash: firmar(otraOrden) } }), /no corresponde/);
    const otroMonto = respuesta({ orderDetails: { orderId: 'clave-iz-1', orderTotalAmount: 100 } });
    await assert.rejects(izipay.crearCargo({ token: otroMonto, monto: 120, idempotencia: 'clave-iz-1', pago: { kr_hash: firmar(otroMonto) } }), /no corresponde/);
  });

  it('rechazado y pendiente', async () => {
    const rechazo = respuesta({ orderStatus: 'UNPAID' });
    assert.equal((await izipay.crearCargo({ token: rechazo, monto: 120, idempotencia: 'clave-iz-1', pago: { kr_hash: firmar(rechazo) } })).aprobado, false);
    const pend = respuesta({ orderStatus: 'RUNNING' });
    assert.equal((await izipay.crearCargo({ token: pend, monto: 120, idempotencia: 'clave-iz-1', pago: { kr_hash: firmar(pend) } })).pendiente, true);
  });

  it('consultar, reembolsar y cancelar', async () => {
    responder(200, { status: 'SUCCESS', answer: { status: 'PAID', detailedStatus: 'CAPTURED', amount: 12000 } });
    assert.deepEqual(await izipay.consultarCargo('uuid-123'), { encontrado: true, estado: 'Aprobado', monto: 120, detalle: 'CAPTURED' });
    responder(200, { status: 'SUCCESS', answer: {} });
    assert.deepEqual(await izipay.reembolsar('uuid-123'), { ok: true });
    assert.equal(llamadas[1].cuerpo.resolutionMode, 'AUTO');
    responder(200, { status: 'SUCCESS', answer: {} });
    await izipay.cancelar('uuid-123');
    assert.equal(llamadas[2].cuerpo.resolutionMode, 'CANCELLATION_ONLY');
  });

  it('sin credenciales avisa qué falta configurar', async () => {
    process.env.IZIPAY_CLAVE = '';
    await assert.rejects(cargar('izipay').prepararPago({ monto: 1, email: 'a@b.pe', idempotencia: 'k' }), /IZIPAY_CLAVE/);
  });
});
