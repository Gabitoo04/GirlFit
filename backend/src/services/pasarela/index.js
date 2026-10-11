// =============================================
// GIRL FIT - Pasarela de pagos (pieza intercambiable)
// =============================================
// PASARELA=simulador (por defecto, modo prueba sin cuenta externa).
// Para producción: crear el adaptador del proveedor (culqi.js, izipay.js o mercadopago.js) con la misma
// interfaz y cambiar PASARELA en el .env:
//   crearCargo({ token, monto, moneda, email, descripcion, idempotencia }) -> { aprobado, pendiente, referencia, codigo, mensaje, metodo, marca, ultimos4 }
//   consultarCargo(referencia) -> { encontrado, estado (Aprobado|Rechazado|Reembolsado|Pendiente), monto }
//   reembolsar(referencia) -> { ok }
//   cancelar(referencia) -> { ok }   (pago pendiente que no se resolvió a tiempo)
const { AppError } = require('../../utils/errores');

const ADAPTADORES = {
  simulador: () => require('./simulador'),
  mercadopago: () => require('./mercadopago')
};

function obtenerPasarela() {
  const nombre = (process.env.PASARELA || 'simulador').toLowerCase();
  const crear = ADAPTADORES[nombre];
  if (!crear) throw new Error(`Pasarela "${nombre}" no implementada (PASARELA en el .env)`);
  return crear();
}

// Datos que necesita el formulario de pago del navegador (nunca incluye llaves secretas)
async function configPublica() {
  const p = obtenerPasarela();
  const modoPrueba = p.esModoPrueba ? await p.esModoPrueba() : !!p.modoPrueba;
  return { proveedor: p.nombre, modo_prueba: modoPrueba, ...(p.configPublica ? p.configPublica() : {}), datos_prueba: modoPrueba && p.datosDePrueba && process.env.PAGOS_MOSTRAR_DATOS_PRUEBA === 'true' ? p.datosDePrueba() : null };
}

// Solo el simulador tokeniza en el servidor (acepta únicamente tarjetas de prueba)
function tokenizar(datos) {
  const p = obtenerPasarela();
  if (!p.tokenizar) throw new AppError('La pasarela configurada tokeniza en el navegador.', 404);
  return p.tokenizar(datos || {});
}

module.exports = { obtenerPasarela, configPublica, tokenizar };
