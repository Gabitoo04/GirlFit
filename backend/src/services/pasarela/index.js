// =============================================
// GIRL FIT - Pasarela de pagos (pieza intercambiable)
// =============================================
// PASARELA=simulador (por defecto, modo prueba sin cuenta externa).
// Para producción: crear el adaptador del proveedor (culqi.js, izipay.js o mercadopago.js) con la misma
// interfaz y cambiar PASARELA en el .env:
//   crearCargo({ token, monto, moneda, email, descripcion, idempotencia }) -> { aprobado, referencia, codigo, mensaje, metodo, marca, ultimos4 }
//   consultarCargo(referencia) -> { encontrado, estado, monto }
//   reembolsar(referencia) -> { ok }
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

module.exports = { obtenerPasarela };
