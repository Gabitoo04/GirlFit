// =============================================
// GIRL FIT - Pasarela Culqi (API v2, Perú) — PREPARADA, AÚN NO ACTIVA
// =============================================
// Lista para migrar desde Mercado Pago: misma interfaz que mercadopago.js. La tarjeta (o Yape) se tokeniza
// en el navegador con Culqi Checkout (llave pública pk_...) y aquí solo se cobra ese token con la llave
// secreta (sk_...). Montos en céntimos. Llaves de prueba: pk_test_... / sk_test_...
// Para activarla falta: el formulario de Culqi Checkout en la web (compras.js), probarla con las llaves de
// prueba de la cuenta del gimnasio y quitarla de PREPARADAS en index.js.
// Variables: CULQI_PUBLIC_KEY, CULQI_SECRET_KEY.
const { marca } = require('../../utils/marca');
const crypto = require('crypto');
const { AppError } = require('../../utils/errores');

const API = 'https://api.culqi.com/v2';
const TIEMPO_MS = 20000;

class ErrorCulqi extends AppError {
  constructor(mensaje, status = 502) { super(mensaje, status); }
}

function llave() {
  const k = (process.env.CULQI_SECRET_KEY || '').trim();
  if (!k) throw new ErrorCulqi('Culqi no está configurado (CULQI_SECRET_KEY en el .env).', 503);
  return k;
}

async function llamar(metodo, ruta, cuerpo) {
  const autorizacion = `Bearer ${llave()}`; // fuera del try: si falta la llave, se avisa eso
  let res;
  try {
    res = await fetch(API + ruta, {
      method: metodo,
      headers: { Authorization: autorizacion, 'Content-Type': 'application/json' },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
      signal: AbortSignal.timeout(TIEMPO_MS)
    });
  } catch (e) {
    throw new ErrorCulqi(e.name === 'TimeoutError' ? 'Culqi no respondió a tiempo. Intenta nuevamente.' : 'No se pudo conectar con Culqi.');
  }
  return { status: res.status, datos: await res.json().catch(() => ({})) };
}

const esModoPrueba = () => !/^sk_live_/.test((process.env.CULQI_SECRET_KEY || '').trim());
const centimos = (monto) => Math.round(Number(monto) * 100);

// Motivos de rechazo (decline_code) en español claro
const MOTIVOS = {
  insufficient_funds: 'Fondos insuficientes. Intenta con otro medio de pago.',
  invalid_cvv: 'El código de seguridad (CVV) es incorrecto.',
  expired_card: 'La tarjeta está vencida.',
  stolen_card: 'No se pudo procesar el pago con esta tarjeta.',
  lost_card: 'No se pudo procesar el pago con esta tarjeta.',
  contact_issuer: 'El banco pide autorizar el pago: la clienta debe llamar a su banco.',
  fraudulent: 'El pago fue rechazado por seguridad. Usa otro medio de pago.',
  issuer_not_available: 'El banco no respondió. Intenta en unos minutos.',
  issuer_decline_operation: 'El banco rechazó el pago.'
};

// pago: { metodo: 'Yape' | 'Tarjeta' } según lo que eligió la clienta en Culqi Checkout
async function crearCargo({ token, monto, descripcion, idempotencia, email, pago = {} }) {
  if (!email) throw new ErrorCulqi('Falta el correo del pagador.', 400);
  const { status, datos } = await llamar('POST', '/charges', {
    amount: centimos(monto),
    currency_code: 'PEN',
    email,
    source_id: token,
    description: String(descripcion || marca()).slice(0, 80),
    metadata: { clave: idempotencia } // para ubicar el cargo desde el panel de Culqi
  });
  const metodo = pago.metodo === 'Yape' || /^ype_/.test(String(token)) ? 'Yape' : 'Tarjeta';
  if (status === 401) {
    console.error('[CULQI] 401: llave secreta rechazada');
    throw new ErrorCulqi('Culqi no aceptó la llave del gimnasio. Revisa CULQI_SECRET_KEY en el .env. No se cobró nada.', 503);
  }
  // Tarjeta que pide autenticación 3D Secure: el formulario de la web debe completarla (aún no soportado)
  if (datos.action_code === 'REVIEW') {
    return { aprobado: false, referencia: null, codigo: 'requiere_3ds', mensaje: 'El banco pide una verificación adicional (3D Secure). Intenta con otra tarjeta o con Yape.', metodo };
  }
  if (status >= 400 || datos.object !== 'charge') {
    const codigo = datos.decline_code || datos.code || `http_${status}`;
    return { aprobado: false, referencia: null, codigo, mensaje: MOTIVOS[datos.decline_code] || datos.user_message || 'El pago fue rechazado. Intenta con otro medio de pago.', metodo };
  }
  const fuente = datos.source || {};
  return {
    aprobado: true,
    referencia: datos.id,
    codigo: (datos.outcome && datos.outcome.code) || 'venta_exitosa',
    mensaje: 'Pago aprobado',
    metodo,
    marca: (fuente.iin && fuente.iin.card_brand) || (metodo === 'Yape' ? 'Yape' : null),
    ultimos4: fuente.last_four || null
  };
}

async function consultarCargo(referencia) {
  const { status, datos } = await llamar('GET', `/charges/${encodeURIComponent(referencia)}`);
  if (status === 404) return { encontrado: false };
  if (status >= 400) throw new ErrorCulqi('No se pudo consultar el pago en Culqi.');
  const monto = Number(datos.amount || 0) / 100;
  const devuelto = Number(datos.amount_refunded || 0) / 100;
  const exitoso = datos.outcome && datos.outcome.type === 'venta_exitosa';
  return { encontrado: true, estado: devuelto > 0 && devuelto >= monto ? 'Reembolsado' : exitoso ? 'Aprobado' : 'Rechazado', monto };
}

async function reembolsar(referencia) {
  const actual = await consultarCargo(referencia);
  if (!actual.encontrado) throw new ErrorCulqi('Culqi no encontró el pago a reembolsar.');
  if (actual.estado === 'Reembolsado') return { ok: true };
  const { status, datos } = await llamar('POST', '/refunds', { amount: centimos(actual.monto), charge_id: referencia, reason: 'solicitud_comprador' });
  if (status >= 400) throw new ErrorCulqi(`Culqi no permitió el reembolso: ${datos.merchant_message || datos.user_message || 'error ' + status}`);
  return { ok: true };
}

// Los cargos de Culqi se resuelven al instante (no quedan "en revisión"): no hay nada que cancelar
async function cancelar() { return { ok: true }; }

// Firma de los avisos (webhooks) de Culqi, si se configura una clave en su panel: HMAC-SHA256 del cuerpo
function verificarFirma({ firma, cuerpo, secreto }) {
  if (!firma || !secreto) return false;
  const esperado = crypto.createHmac('sha256', secreto).update(typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo)).digest('hex');
  return esperado.length === String(firma).length && crypto.timingSafeEqual(Buffer.from(esperado), Buffer.from(String(firma)));
}

module.exports = {
  nombre: 'culqi',
  get modoPrueba() { return esModoPrueba(); },
  esModoPrueba: async () => esModoPrueba(),
  crearCargo, consultarCargo, reembolsar, cancelar, verificarFirma,
  // Tarjetas de prueba: ver la documentación de Culqi (no se copian aquí para no dejar datos desactualizados)
  configPublica: () => ({ public_key: (process.env.CULQI_PUBLIC_KEY || '').trim() })
};
