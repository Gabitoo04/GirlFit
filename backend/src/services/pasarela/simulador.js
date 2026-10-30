// =============================================
// GIRL FIT - Pasarela SIMULADA (modo prueba)
// =============================================
// Imita a una pasarela real (Culqi / Izipay / Mercado Pago): tokenizar -> cobrar -> consultar -> reembolsar.
// SOLO acepta las tarjetas y celulares de prueba de abajo: cualquier tarjeta real se rechaza y nunca se guarda.
// Para producción se reemplaza por el adaptador del proveedor (PASARELA=culqi, etc.).
const crypto = require('crypto');
const { pool } = require('../../config/db');

const TARJETAS_PRUEBA = [
  { numero: '4111111111111111', marca: 'Visa', resultado: 'aprobado', descripcion: 'Aprobada' },
  { numero: '5111111111111118', marca: 'Mastercard', resultado: 'aprobado', descripcion: 'Aprobada' },
  { numero: '4000020000000000', marca: 'Visa', resultado: 'fondos_insuficientes', descripcion: 'Rechazada: fondos insuficientes' },
  { numero: '4000040000000008', marca: 'Visa', resultado: 'tarjeta_robada', descripcion: 'Rechazada: tarjeta reportada como robada' },
  { numero: '4000050000000006', marca: 'Visa', resultado: 'tarjeta_vencida', descripcion: 'Rechazada: tarjeta vencida' },
  { numero: '5000060000000007', marca: 'Mastercard', resultado: 'error_procesador', descripcion: 'Rechazada: error del banco emisor' },
  { numero: '4000070000000005', marca: 'Visa', resultado: 'pendiente', descripcion: 'Queda en revisión (se resuelve después)' }
];
const YAPE_PRUEBA = [
  { celular: '900000001', resultado: 'aprobado', descripcion: 'Aprobado (cualquier código de 6 dígitos)' },
  { celular: '900000002', resultado: 'fondos_insuficientes', descripcion: 'Rechazado: saldo insuficiente' }
];
const MENSAJES = {
  aprobado: 'Pago aprobado',
  fondos_insuficientes: 'Fondos insuficientes. Intenta con otro medio de pago.',
  tarjeta_robada: 'La tarjeta fue rechazada por el banco (reportada).',
  tarjeta_vencida: 'La tarjeta está vencida.',
  error_procesador: 'El banco emisor no respondió. Intenta nuevamente.',
  pendiente: 'El pago quedó pendiente de revisión.'
};

const TOKEN_EXPIRA_MS = 10 * 60 * 1000;
const tokens = new Map(); // token -> { metodo, marca, ultimos4, resultado, expira }
const cargos = new Map(); // referencia -> { estado, monto }

const aleatorio = (prefijo) => prefijo + crypto.randomBytes(12).toString('hex');

class ErrorPasarela extends Error {
  constructor(mensaje, status = 400) { super(mensaje); this.status = status; this.expose = true; }
}

// Lo que haría el formulario del proveedor en el navegador: convierte la tarjeta en un token de un solo uso
function tokenizar({ metodo, numero, vencimiento, cvv, celular, codigo }) {
  let datos;
  if (metodo === 'Yape') {
    const cel = String(celular || '').replace(/\D/g, '');
    if (!/^\d{6}$/.test(String(codigo || ''))) throw new ErrorPasarela('El código de aprobación de Yape tiene 6 dígitos.');
    const y = YAPE_PRUEBA.find(x => x.celular === cel);
    if (!y) throw new ErrorPasarela('Modo prueba: usa uno de los celulares Yape de prueba.');
    datos = { metodo: 'Yape', marca: 'Yape', ultimos4: cel.slice(-4), resultado: y.resultado };
  } else {
    const num = String(numero || '').replace(/\D/g, '');
    const t = TARJETAS_PRUEBA.find(x => x.numero === num);
    if (!t) throw new ErrorPasarela('Modo prueba: solo se aceptan las tarjetas de prueba. No ingreses tarjetas reales.');
    const m = String(vencimiento || '').match(/^(\d{2})\/(\d{2})$/);
    if (!m || Number(m[1]) < 1 || Number(m[1]) > 12) throw new ErrorPasarela('Vencimiento inválido (usa MM/AA).');
    const ahora = new Date();
    const finMes = new Date(2000 + Number(m[2]), Number(m[1]), 0, 23, 59, 59);
    if (finMes < ahora) throw new ErrorPasarela('La fecha de vencimiento ya pasó.');
    if (!/^\d{3,4}$/.test(String(cvv || ''))) throw new ErrorPasarela('CVV inválido.');
    datos = { metodo: 'Tarjeta', marca: t.marca, ultimos4: num.slice(-4), resultado: t.resultado };
  }
  const token = aleatorio('tkn_test_');
  for (const [k, v] of tokens) if (v.expira < Date.now()) tokens.delete(k); // los vencidos sin usar no se acumulan
  tokens.set(token, { ...datos, expira: Date.now() + TOKEN_EXPIRA_MS });
  return { token, metodo: datos.metodo, marca: datos.marca, ultimos4: datos.ultimos4 };
}

async function crearCargo({ token, monto }) {
  const t = tokens.get(token);
  tokens.delete(token); // un solo uso
  if (!t || t.expira < Date.now()) {
    return { aprobado: false, codigo: 'token_invalido', mensaje: 'El token de pago expiró o ya se usó. Vuelve a ingresar los datos.' };
  }
  const referencia = aleatorio('chr_test_');
  const aprobado = t.resultado === 'aprobado';
  const pendiente = t.resultado === 'pendiente';
  cargos.set(referencia, { estado: aprobado ? 'Aprobado' : pendiente ? 'Pendiente' : 'Rechazado', monto: Number(monto) });
  return {
    aprobado, pendiente, referencia, codigo: t.resultado, mensaje: MENSAJES[t.resultado] || 'Pago rechazado',
    metodo: t.metodo, marca: t.marca, ultimos4: t.ultimos4
  };
}

// Lo que en Mercado Pago decide el banco más tarde: aprueba o rechaza un cargo pendiente (solo pruebas)
function resolverPendiente(referencia, estado) {
  const c = cargos.get(referencia);
  if (!c || c.estado !== 'Pendiente') throw new Error(`El cargo ${referencia} no está pendiente`);
  c.estado = estado;
}

async function cancelar(referencia) {
  const c = cargos.get(referencia);
  if (c) c.estado = 'Rechazado';
  return { ok: true };
}

// Estado del cargo "en la pasarela". El simulador lo recuerda en memoria;
// tras reiniciar el servidor usa el registro guardado (en una pasarela real se consulta su API).
async function consultarCargo(referencia) {
  const c = cargos.get(referencia);
  if (c) return { encontrado: true, estado: c.estado, monto: c.monto };
  const [[t]] = await pool.query('SELECT estado, monto FROM transacciones_pasarela WHERE referencia = ?', [referencia]);
  return t ? { encontrado: true, estado: t.estado, monto: Number(t.monto) } : { encontrado: false };
}

async function reembolsar(referencia) {
  const c = cargos.get(referencia);
  if (c) c.estado = 'Reembolsado';
  else cargos.set(referencia, { estado: 'Reembolsado' });
  return { ok: true };
}

module.exports = {
  nombre: 'simulador',
  modoPrueba: true,
  tokenizar, crearCargo, consultarCargo, reembolsar, cancelar, resolverPendiente,
  datosDePrueba: () => ({
    tarjetas: TARJETAS_PRUEBA.map(({ numero, marca, descripcion }) => ({ numero, marca, descripcion })),
    yape: YAPE_PRUEBA.map(({ celular, descripcion }) => ({ celular, descripcion }))
  })
};
