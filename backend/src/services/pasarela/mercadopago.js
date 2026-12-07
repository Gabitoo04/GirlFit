// =============================================
// GIRL FIT - Pasarela Mercado Pago (Checkout API, Perú)
// =============================================
// La tarjeta se tokeniza en el navegador con MercadoPago.js (Card Payment Brick) y Yape con mp.yape():
// el número de tarjeta nunca pasa por nuestro servidor. Aquí solo se usa el token con el Access Token.
// Variables: MP_PUBLIC_KEY, MP_ACCESS_TOKEN (de PRUEBA mientras se desarrolla).
const { marca } = require('../../utils/marca');
const crypto = require('crypto');
const { AppError } = require('../../utils/errores');

const API = 'https://api.mercadopago.com';
const TIEMPO_MS = 20000;

// Motivos de rechazo frecuentes, en español claro
const MOTIVOS = {
  cc_rejected_insufficient_amount: 'Fondos insuficientes. Intenta con otro medio de pago.',
  cc_rejected_bad_filled_security_code: 'El código de seguridad (CVV) es incorrecto.',
  cc_rejected_bad_filled_date: 'La fecha de vencimiento es incorrecta.',
  cc_rejected_bad_filled_other: 'Revisa los datos de la tarjeta.',
  cc_rejected_bad_filled_card_number: 'Revisa el número de la tarjeta.',
  cc_rejected_call_for_authorize: 'El banco pide autorizar el pago: la clienta debe llamar a su banco.',
  cc_rejected_card_disabled: 'La tarjeta está deshabilitada. La clienta debe activarla con su banco.',
  cc_rejected_duplicated_payment: 'Pago duplicado: ya se hizo un pago igual hace un momento.',
  cc_rejected_high_risk: 'El pago fue rechazado por seguridad. Usa otro medio de pago.',
  cc_rejected_max_attempts: 'Se superó el número de intentos permitidos.',
  cc_rejected_blacklist: 'No se pudo procesar el pago con esta tarjeta.',
  cc_rejected_card_type_not_allowed: 'Este tipo de tarjeta no está permitido.',
  cc_amount_rate_limit_exceeded: 'Se superó el límite de monto del medio de pago.',
  cc_rejected_other_reason: 'El banco rechazó el pago.',
  cc_unsupported_unsupported: 'Medio de pago no soportado.',
  pending_contingency: 'El pago quedó pendiente de revisión.',
  pending_review_manual: 'El pago quedó pendiente de revisión.'
};

// Errores de comunicación: su mensaje sí se muestra (AppError), sin detalles internos
class ErrorMP extends AppError {
  constructor(mensaje, status = 502) { super(mensaje, status); }
}

function token() {
  const t = (process.env.MP_ACCESS_TOKEN || '').trim();
  if (!t) throw new ErrorMP('Mercado Pago no está configurado (MP_ACCESS_TOKEN en el .env).', 503);
  return t;
}

async function llamar(metodo, ruta, cuerpo, idempotencia) {
  const headers = { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' };
  if (idempotencia) headers['X-Idempotency-Key'] = idempotencia;
  let res;
  try {
    res = await fetch(API + ruta, { method: metodo, headers, body: cuerpo ? JSON.stringify(cuerpo) : undefined, signal: AbortSignal.timeout(TIEMPO_MS) });
  } catch (e) {
    throw new ErrorMP(e.name === 'TimeoutError' ? 'Mercado Pago no respondió a tiempo. Intenta nuevamente.' : 'No se pudo conectar con Mercado Pago.');
  }
  const datos = await res.json().catch(() => ({}));
  return { status: res.status, datos };
}

// ¿Las credenciales son de un usuario de prueba? (para mostrar el aviso MODO PRUEBA). Se consulta una vez.
let _modoPrueba = null;
async function esModoPrueba() {
  if (_modoPrueba !== null) return _modoPrueba;
  // Credenciales de prueba de la cuenta real: empiezan con TEST-
  if (/^TEST-/.test((process.env.MP_ACCESS_TOKEN || '').trim())) return (_modoPrueba = true);
  try {
    const { status, datos } = await llamar('GET', '/users/me');
    if (status === 200) _modoPrueba = Array.isArray(datos.tags) && datos.tags.includes('test_user');
  } catch (e) { /* sin red: se asume prueba hasta poder consultar */ }
  return _modoPrueba === null ? true : _modoPrueba;
}

const MARCAS = { visa: 'Visa', master: 'Mastercard', amex: 'Amex', diners: 'Diners', debvisa: 'Visa Débito', debmaster: 'Mastercard Débito', yape: 'Yape' };

// pago: datos que entrega el formulario de Mercado Pago (payment_method_id, issuer_id, installments, payer)
async function crearCargo({ token: tokenPago, monto, descripcion, idempotencia, email, pago = {} }) {
  const esYape = pago.payment_method_id === 'yape';
  const payer = { email: (pago.payer && pago.payer.email) || email };
  if (!esYape && pago.payer && pago.payer.identification && pago.payer.identification.number) {
    payer.identification = { type: pago.payer.identification.type, number: String(pago.payer.identification.number) };
  }
  if (!payer.email) throw new ErrorMP('Falta el correo del pagador.', 400);
  const cuerpo = {
    transaction_amount: Number(monto),
    token: tokenPago,
    description: String(descripcion || marca()).slice(0, 200),
    installments: esYape ? 1 : Math.max(1, parseInt(pago.installments, 10) || 1),
    payment_method_id: pago.payment_method_id,
    payer,
    external_reference: idempotencia,
    statement_descriptor: require('../../utils/marca').marcaTarjeta() // lo que ve la clienta en su estado de cuenta
  };
  if (!esYape && pago.issuer_id) cuerpo.issuer_id = String(pago.issuer_id);

  const { status, datos } = await llamar('POST', '/v1/payments', cuerpo, idempotencia);
  if (status === 401 || status === 403) {
    // Problema de configuración, no de la tarjeta: no se registra como rechazo de la clienta
    console.error(`[MERCADO PAGO] ${status}: ${datos.message || 'credenciales rechazadas'}`);
    throw new ErrorMP('Mercado Pago no aceptó las credenciales del gimnasio (¿no están activadas?). Revisa MP_ACCESS_TOKEN en el .env. No se cobró nada.', 503);
  }
  if (status >= 400 || !datos.id) {
    // Error de validación (token vencido, datos incompletos...): no se creó ningún cargo
    let causa = (datos.cause && datos.cause[0] && datos.cause[0].description) || datos.message || 'Mercado Pago rechazó la solicitud.';
    if (/payer\.email/.test(causa)) causa = 'Mercado Pago no acepta el correo de la clienta. Corrígelo (debe ser un correo real) y vuelve a intentar.';
    return { aprobado: false, referencia: null, codigo: `http_${status}`, mensaje: `No se pudo procesar el pago: ${causa}`, metodo: esYape ? 'Yape' : 'Tarjeta' };
  }

  const referencia = String(datos.id);
  const metodo = datos.payment_method_id === 'yape' ? 'Yape' : 'Tarjeta';
  const base = {
    referencia, metodo,
    marca: MARCAS[datos.payment_method_id] || datos.payment_method_id,
    ultimos4: (datos.card && datos.card.last_four_digits) || null,
    codigo: datos.status_detail || datos.status
  };
  if (datos.status === 'approved') return { ...base, aprobado: true, mensaje: 'Pago aprobado' };

  // Pendiente (en revisión): queda a la espera; Mercado Pago avisa cuando se resuelva (pagosPendientesService)
  if (datos.status === 'pending' || datos.status === 'in_process') {
    return { ...base, aprobado: false, pendiente: true, mensaje: MOTIVOS[datos.status_detail] || 'El pago quedó pendiente de revisión.' };
  }
  return { ...base, aprobado: false, mensaje: MOTIVOS[datos.status_detail] || 'El pago fue rechazado. Intenta con otro medio de pago.' };
}

// Un pago pendiente que nunca se resolvió: se cancela para que no se apruebe después
async function cancelar(referencia) {
  const { status, datos } = await llamar('PUT', `/v1/payments/${encodeURIComponent(referencia)}`, { status: 'cancelled' });
  if (status >= 400) throw new ErrorMP(`Mercado Pago no permitió cancelar el pago: ${datos.message || 'error ' + status}`);
  return { ok: true };
}

// Firma de las notificaciones (webhook): x-signature "ts=...,v1=<hmac>" con la clave secreta del panel
// de Mercado Pago (MP_WEBHOOK_SECRET). Plantilla oficial: "id:<data.id>;request-id:<x-request-id>;ts:<ts>;"
function verificarFirma({ firma, requestId, dataId, secreto }) {
  const partes = Object.fromEntries(String(firma || '').split(',').map(p => p.trim().split('=')).filter(p => p.length === 2));
  if (!partes.ts || !partes.v1) return false;
  const id = /^[a-z0-9]+$/i.test(String(dataId || '')) ? String(dataId).toLowerCase() : dataId;
  let plantilla = '';
  if (id) plantilla += `id:${id};`;
  if (requestId) plantilla += `request-id:${requestId};`;
  plantilla += `ts:${partes.ts};`;
  const esperado = crypto.createHmac('sha256', secreto).update(plantilla).digest('hex');
  return esperado.length === partes.v1.length && crypto.timingSafeEqual(Buffer.from(esperado), Buffer.from(partes.v1));
}

const ESTADOS = {
  approved: 'Aprobado', refunded: 'Reembolsado', charged_back: 'Reembolsado', cancelled: 'Rechazado', rejected: 'Rechazado',
  pending: 'Pendiente', in_process: 'Pendiente', authorized: 'Pendiente', in_mediation: 'Pendiente'
};

async function consultarCargo(referencia) {
  const { status, datos } = await llamar('GET', `/v1/payments/${encodeURIComponent(referencia)}`);
  if (status === 404) return { encontrado: false };
  if (status >= 400) throw new ErrorMP('No se pudo consultar el pago en Mercado Pago.');
  // Reembolso parcial o total: si se devolvió todo, cuenta como reembolsado
  const reembolsado = Number(datos.transaction_amount_refunded || 0) >= Number(datos.transaction_amount || 0) && Number(datos.transaction_amount_refunded || 0) > 0;
  return {
    encontrado: true,
    estado: reembolsado ? 'Reembolsado' : (ESTADOS[datos.status] || datos.status),
    monto: Number(datos.transaction_amount),
    detalle: datos.status_detail
  };
}

async function reembolsar(referencia) {
  const { status, datos } = await llamar('POST', `/v1/payments/${encodeURIComponent(referencia)}/refunds`, {}, crypto.randomUUID());
  if (status >= 400) {
    // Si ya estaba reembolsado, no es un error
    const actual = await consultarCargo(referencia).catch(() => null);
    if (actual && actual.estado === 'Reembolsado') return { ok: true };
    throw new ErrorMP(`Mercado Pago no permitió el reembolso: ${datos.message || 'error ' + status}`);
  }
  return { ok: true };
}

module.exports = {
  nombre: 'mercadopago',
  get modoPrueba() { return _modoPrueba === null ? true : _modoPrueba; },
  esModoPrueba,
  crearCargo, consultarCargo, reembolsar, cancelar, verificarFirma,
  configPublica: () => ({ public_key: (process.env.MP_PUBLIC_KEY || '').trim() }),
  datosDePrueba: () => ({
    tarjetas: [
      { numero: '4009175332806176', marca: 'Visa', descripcion: 'Titular APRO = aprobada · FUND = sin fondos · OTHE = rechazada' },
      { numero: '5031755734530604', marca: 'Mastercard', descripcion: 'CVV 123 · vence 11/30 · DNI 12345678' }
    ],
    yape: [
      { celular: '111111111', descripcion: 'Aprobado (código 123456)' },
      { celular: '111111112', descripcion: 'Rechazado: requiere autorización (código 123456)' }
    ]
  })
};
