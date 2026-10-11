// Adaptador de Mercado Pago con respuestas simuladas de su API (no usa internet ni credenciales reales).
const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');

let mp, fetchOriginal, llamadas, respuestas;
const responder = (status, cuerpo) => respuestas.push({ status, cuerpo });

beforeEach(() => {
  process.env.MP_ACCESS_TOKEN = 'TEST-token-de-prueba';
  fetchOriginal = global.fetch;
  llamadas = []; respuestas = [];
  global.fetch = async (url, opciones = {}) => {
    llamadas.push({ url, metodo: opciones.method, headers: opciones.headers, cuerpo: opciones.body ? JSON.parse(opciones.body) : null });
    const r = respuestas.shift() || { status: 500, cuerpo: {} };
    return { status: r.status, json: async () => r.cuerpo };
  };
  delete require.cache[require.resolve('../src/services/pasarela/mercadopago')];
  mp = require('../src/services/pasarela/mercadopago');
});
afterEach(() => { global.fetch = fetchOriginal; });

const pagoTarjeta = { payment_method_id: 'visa', issuer_id: '310', installments: 1, payer: { email: 'clienta@prueba.pe', identification: { type: 'DNI', number: '12345678' } } };

describe('Mercado Pago', () => {
  it('pago aprobado: envía token, monto, idempotencia y devuelve marca y últimos 4', async () => {
    responder(201, { id: 123, status: 'approved', status_detail: 'accredited', payment_method_id: 'visa', card: { last_four_digits: '6176' } });
    const r = await mp.crearCargo({ token: 'tok', monto: 70, descripcion: 'Renovación', idempotencia: 'clave-123', pago: pagoTarjeta });
    assert.equal(r.aprobado, true);
    assert.equal(r.referencia, '123');
    assert.equal(r.marca, 'Visa');
    assert.equal(r.ultimos4, '6176');
    const [l] = llamadas;
    assert.match(l.url, /\/v1\/payments$/);
    assert.equal(l.headers['X-Idempotency-Key'], 'clave-123');
    assert.equal(l.headers.Authorization, 'Bearer TEST-token-de-prueba');
    assert.equal(l.cuerpo.transaction_amount, 70);
    assert.equal(l.cuerpo.issuer_id, '310');
    assert.deepEqual(l.cuerpo.payer.identification, { type: 'DNI', number: '12345678' });
  });

  it('rechazo por fondos: mensaje en español', async () => {
    responder(201, { id: 124, status: 'rejected', status_detail: 'cc_rejected_insufficient_amount', payment_method_id: 'visa' });
    const r = await mp.crearCargo({ token: 'tok', monto: 70, idempotencia: 'k', pago: pagoTarjeta });
    assert.equal(r.aprobado, false);
    assert.match(r.mensaje, /Fondos insuficientes/);
  });

  it('pago pendiente: queda en espera (no se cancela) y se consulta como Pendiente', async () => {
    responder(201, { id: 125, status: 'in_process', status_detail: 'pending_contingency', payment_method_id: 'visa' });
    const r = await mp.crearCargo({ token: 'tok', monto: 70, idempotencia: 'k', pago: pagoTarjeta });
    assert.equal(r.aprobado, false);
    assert.equal(r.pendiente, true);
    assert.equal(r.referencia, '125');
    assert.equal(llamadas.length, 1, 'no intenta cancelarlo');
    responder(200, { id: 125, status: 'in_process', transaction_amount: 70 });
    assert.equal((await mp.consultarCargo('125')).estado, 'Pendiente');
  });

  it('cancelar un pendiente vencido', async () => {
    responder(200, { id: 125, status: 'cancelled' });
    assert.deepEqual(await mp.cancelar('125'), { ok: true });
    assert.equal(llamadas[0].metodo, 'PUT');
    assert.deepEqual(llamadas[0].cuerpo, { status: 'cancelled' });
  });

  it('firma de la notificación: acepta la correcta y rechaza la alterada', () => {
    const crypto = require('crypto');
    const secreto = 'clave-secreta-webhook';
    const ts = '1704908010';
    const v1 = crypto.createHmac('sha256', secreto).update(`id:125;request-id:req-1;ts:${ts};`).digest('hex');
    assert.equal(mp.verificarFirma({ firma: `ts=${ts},v1=${v1}`, requestId: 'req-1', dataId: '125', secreto }), true);
    assert.equal(mp.verificarFirma({ firma: `ts=${ts},v1=${v1}`, requestId: 'req-1', dataId: '999', secreto }), false, 'otro pago');
    assert.equal(mp.verificarFirma({ firma: `ts=${ts},v1=${'0'.repeat(64)}`, requestId: 'req-1', dataId: '125', secreto }), false);
    assert.equal(mp.verificarFirma({ firma: '', requestId: 'req-1', dataId: '125', secreto }), false);
  });

  it('Yape: una cuota, sin documento, método "yape"', async () => {
    responder(201, { id: 126, status: 'approved', payment_method_id: 'yape' });
    const r = await mp.crearCargo({ token: 'yape-tok', monto: 50, idempotencia: 'k', email: 'x@prueba.pe', pago: { payment_method_id: 'yape' } });
    assert.equal(r.metodo, 'Yape');
    assert.equal(llamadas[0].cuerpo.installments, 1);
    assert.equal(llamadas[0].cuerpo.payer.email, 'x@prueba.pe');
    assert.equal(llamadas[0].cuerpo.payer.identification, undefined);
  });

  it('credenciales no aceptadas (401): error de configuración, no rechazo de la clienta', async () => {
    responder(401, { message: 'Unauthorized use of live credentials' });
    await assert.rejects(() => mp.crearCargo({ token: 'tok', monto: 70, idempotencia: 'k', pago: pagoTarjeta }), (e) => e.status === 503 && /credenciales/.test(e.message));
  });

  it('consultar y reembolsar', async () => {
    responder(200, { id: 127, status: 'approved', transaction_amount: 70, transaction_amount_refunded: 0 });
    assert.deepEqual(await mp.consultarCargo('127'), { encontrado: true, estado: 'Aprobado', monto: 70, detalle: undefined });
    responder(201, { id: 9, status: 'approved' });
    assert.deepEqual(await mp.reembolsar('127'), { ok: true });
    assert.match(llamadas[1].url, /\/v1\/payments\/127\/refunds$/);
    responder(200, { id: 127, status: 'refunded', transaction_amount: 70, transaction_amount_refunded: 70 });
    assert.equal((await mp.consultarCargo('127')).estado, 'Reembolsado');
  });

  it('sin MP_ACCESS_TOKEN avisa que falta configurar', async () => {
    delete process.env.MP_ACCESS_TOKEN;
    await assert.rejects(() => mp.consultarCargo('1'), (e) => e.status === 503);
  });
});
