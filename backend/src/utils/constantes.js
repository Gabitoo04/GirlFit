// Valores compartidos entre módulos (deben coincidir con los ENUM de la BD)
const METODOS_PAGO = ['Efectivo', 'Yape', 'Plin', 'Transferencia', 'Tarjeta'];

// Fechas como 'YYYY-MM-DD' en hora LOCAL (toISOString usaría UTC y después de las 19:00 daría el día siguiente)
function fechaLocal(fecha = new Date()) {
  const d = new Date(fecha);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function sumarDias(fechaTexto, dias) {
  const [a, m, d] = fechaTexto.split('-').map(Number);
  return fechaLocal(new Date(a, m - 1, d + dias));
}

module.exports = { METODOS_PAGO, fechaLocal, sumarDias };
