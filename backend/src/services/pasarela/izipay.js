// =============================================
// GIRL FIT - Pasarela Izipay (API REST V4, Perú) — PREPARADA, AÚN NO ACTIVA
// =============================================
// Lista para migrar desde Mercado Pago, con la misma interfaz que mercadopago.js. Izipay trabaja distinto:
//   1) prepararPago(): el servidor crea un "formToken" con el monto (aquí lo fija el servidor, no el navegador).
//   2) El navegador muestra el formulario incrustado de Izipay con ese formToken; la clienta paga ahí.
//   3) El navegador recibe kr-answer (JSON) y kr-hash (firma). crearCargo() recibe kr-answer como "token" y
//      kr-hash en pago.kr_hash: valida la firma, el monto y el pedido antes de dar el pago por bueno.
// Para activarla falta: la ruta que llame a prepararPago(), el formulario de Izipay en la web (compras.js),
// probarla con las claves de prueba de la cuenta del gimnasio y quitarla de PREPARADAS en index.js.
// Variables (Back Office Izipay → Configuración → Claves de API REST):
//   IZIPAY_USUARIO (identificador de tienda), IZIPAY_CLAVE (testpassword_... / prodpassword_...),
//   IZIPAY_CLAVE_PUBLICA (para el navegador) y IZIPAY_CLAVE_HMAC (firma kr-hash).
const crypto = require('crypto');
const { AppError } = require('../../utils/errores');

const API = 'https://api.micuentaweb.pe/api-payment/V4';
const TIEMPO_MS = 20000;

class ErrorIzipay extends AppError {
  constructor(mensaje, status = 502) { super(mensaje, status); }
}

function credenciales() {
  const usuario = (process.env.IZIPAY_USUARIO || '').trim();
  const clave = (process.env.IZIPAY_CLAVE || '').trim();
  if (!usuario || !clave) throw new ErrorIzipay('Izipay no está configurado (IZIPAY_USUARIO e IZIPAY_CLAVE en el .env).', 503);
  return Buffer.from(`${usuario}:${clave}`).toString('base64');
}

async function llamar(ruta, cuerpo) {
  const autorizacion = `Basic ${credenciales()}`; // fuera del try: si faltan, se avisa eso
  let res;
  try {
    res = await fetch(API + ruta, {
      method: 'POST',
      headers: { Authorization: autorizacion, 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(TIEMPO_MS)
    });
  } catch (e) {
    throw new ErrorIzipay(e.name === 'TimeoutError' ? 'Izipay no respondió a tiempo. Intenta nuevamente.' : 'No se pudo conectar con Izipay.');
  }
  const datos = await res.json().catch(() => ({}));
  if (res.status === 401) {
    console.error('[IZIPAY] 401: credenciales rechazadas');
    throw new ErrorIzipay('Izipay no aceptó las credenciales del gimnasio. Revisa IZIPAY_USUARIO e IZIPAY_CLAVE en el .env. No se cobró nada.', 503);
  }
  return { status: res.status, datos };
}

const esModoPrueba = () => !/^prodpassword_/.test((process.env.IZIPAY_CLAVE || '').trim());
const centimos = (monto) => Math.round(Number(monto) * 100);

// Paso 1: formToken para el formulario del navegador. orderId = clave de idempotencia del intento.
async function prepararPago({ monto, email, idempotencia }) {
  const { datos } = await llamar('/Charge/CreatePayment', { amount: centimos(monto), currency: 'PEN', orderId: idempotencia, customer: { email } });
  if (datos.status !== 'SUCCESS' || !datos.answer || !datos.answer.formToken) {
    throw new ErrorIzipay(`Izipay no pudo preparar el pago: ${(datos.answer && datos.answer.errorMessage) || 'respuesta inesperada'}`);
  }
  return { formToken: datos.answer.formToken };
}

// kr-hash: HMAC-SHA256 de kr-answer con la clave HMAC (respuesta del navegador) o con la clave de la API (aviso IPN)
function verificarFirma({ respuesta, firma, secreto }) {
  if (!firma || !secreto || typeof respuesta !== 'string') return false;
  const esperado = crypto.createHmac('sha256', secreto).update(respuesta, 'utf8').digest('hex');
  return esperado.length === String(firma).length && crypto.timingSafeEqual(Buffer.from(esperado), Buffer.from(String(firma)));
}

const MARCAS = { VISA: 'Visa', MASTERCARD: 'Mastercard', AMEX: 'Amex', DINERS: 'Diners', YAPE: 'Yape' };

// Paso 3: token = kr-answer (texto JSON tal cual llegó), pago.kr_hash = kr-hash
async function crearCargo({ token, monto, idempotencia, pago = {} }) {
  const secreto = (process.env.IZIPAY_CLAVE_HMAC || '').trim();
  if (!secreto) throw new ErrorIzipay('Falta IZIPAY_CLAVE_HMAC en el .env para validar el pago.', 503);
  // Sin firma válida no se confía en nada de lo que diga el navegador
  if (!verificarFirma({ respuesta: token, firma: pago.kr_hash, secreto })) throw new ErrorIzipay('La respuesta del pago no tiene una firma válida.', 400);
  let r;
  try { r = JSON.parse(token); } catch (e) { throw new ErrorIzipay('La respuesta del pago no es válida.', 400); }
  const pedido = r.orderDetails || {};
  const tx = (r.transactions || [])[0] || {};
  const tarjeta = (tx.transactionDetails && tx.transactionDetails.cardDetails) || {};
  const marca = MARCAS[String(tarjeta.effectiveBrand || '').toUpperCase()] || tarjeta.effectiveBrand || null;
  const base = {
    referencia: tx.uuid || null,
    metodo: marca === 'Yape' ? 'Yape' : 'Tarjeta',
    marca,
    ultimos4: tarjeta.pan ? String(tarjeta.pan).slice(-4) : null,
    codigo: tx.detailedErrorCode || tx.detailedStatus || r.orderStatus
  };
  // El pedido y el monto deben ser los que fijó el servidor en prepararPago()
  if (pedido.orderId !== idempotencia || Number(pedido.orderTotalAmount) !== centimos(monto)) {
    throw new ErrorIzipay('El pago no corresponde a esta compra. No se registró.', 400);
  }
  if (r.orderStatus === 'PAID') return { ...base, aprobado: true, mensaje: 'Pago aprobado' };
  if (r.orderStatus === 'RUNNING') return { ...base, aprobado: false, pendiente: true, mensaje: 'El pago quedó pendiente de revisión.' };
  return { ...base, aprobado: false, mensaje: 'El pago fue rechazado. Intenta con otro medio de pago.' };
}

async function consultarCargo(referencia) {
  const { datos } = await llamar('/Transaction/Get', { uuid: referencia });
  if (datos.status !== 'SUCCESS') return { encontrado: false };
  const t = datos.answer || {};
  const estado = t.detailedStatus === 'CANCELLED' ? 'Rechazado'
    : t.status === 'PAID' ? 'Aprobado' : t.status === 'RUNNING' ? 'Pendiente' : 'Rechazado';
  return { encontrado: true, estado, monto: Number(t.amount || 0) / 100, detalle: t.detailedStatus };
}

// Anula si aún no se liquidó o reembolsa si ya se liquidó (Izipay decide con resolutionMode AUTO)
async function reembolsar(referencia) {
  const { datos } = await llamar('/Transaction/CancelOrRefund', { uuid: referencia, resolutionMode: 'AUTO' });
  if (datos.status !== 'SUCCESS') throw new ErrorIzipay(`Izipay no permitió el reembolso: ${(datos.answer && datos.answer.errorMessage) || 'error'}`);
  return { ok: true };
}

async function cancelar(referencia) {
  const { datos } = await llamar('/Transaction/CancelOrRefund', { uuid: referencia, resolutionMode: 'CANCELLATION_ONLY' });
  if (datos.status !== 'SUCCESS') throw new ErrorIzipay(`Izipay no permitió cancelar el pago: ${(datos.answer && datos.answer.errorMessage) || 'error'}`);
  return { ok: true };
}

module.exports = {
  nombre: 'izipay',
  get modoPrueba() { return esModoPrueba(); },
  esModoPrueba: async () => esModoPrueba(),
  prepararPago, crearCargo, consultarCargo, reembolsar, cancelar, verificarFirma,
  configPublica: () => ({ public_key: (process.env.IZIPAY_CLAVE_PUBLICA || '').trim(), script: 'https://static.micuentaweb.pe/static/js/krypton-client/V4.0/stable/kr-payment-form.min.js' })
};
