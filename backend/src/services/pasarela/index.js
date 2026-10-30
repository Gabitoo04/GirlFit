// =============================================
// GIRL FIT - Pasarela de pagos (pieza intercambiable)
// =============================================
// PASARELA=simulador (por defecto, modo prueba sin cuenta externa) o mercadopago.
// culqi.js e izipay.js están PREPARADOS para migrar, pero no se pueden activar todavía (ver PREPARADAS).
// Cada adaptador tiene la misma interfaz:
//   crearCargo({ token, monto, moneda, email, descripcion, idempotencia }) -> { aprobado, pendiente, referencia, codigo, mensaje, metodo, marca, ultimos4 }
//   consultarCargo(referencia) -> { encontrado, estado (Aprobado|Rechazado|Reembolsado|Pendiente), monto }
//   reembolsar(referencia) -> { ok }
//   cancelar(referencia) -> { ok }   (pago pendiente que no se resolvió a tiempo)
const { AppError } = require('../../utils/errores');

const ADAPTADORES = {
  simulador: () => require('./simulador'),
  mercadopago: () => require('./mercadopago')
};

// Adaptadores listos del lado del servidor, pero sin el formulario de pago de la web ni pruebas con la cuenta
// real del proveedor. Al completarlos, se pasan a ADAPTADORES.
const PREPARADAS = { culqi: 'Culqi', izipay: 'Izipay' };

// Sin PASARELA en el .env no se cobra: antes caía al simulador y aceptaba tarjetas de prueba como pagos reales
function obtenerPasarela() {
  const nombre = (process.env.PASARELA || '').trim().toLowerCase();
  if (!nombre) throw new AppError('Los pagos en línea no están disponibles por ahora. Acércate a recepción para pagar.', 503);
  if (PREPARADAS[nombre]) throw new AppError(`${PREPARADAS[nombre]} está preparada pero aún no activada: falta su formulario de pago en la web y probarla con la cuenta del gimnasio. Usa PASARELA=mercadopago o simulador.`, 503);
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
