// =============================================
// GIRL FIT - Número de operación de Yape, Plin y transferencia
// =============================================
// Cobrado en persona con Yape, Plin o transferencia: hay que anotar el número de operación que sale en el comprobante
// que muestra la clienta. Así una captura falsa deja rastro (se puede cruzar con el estado de cuenta) y la misma
// captura no sirve dos veces: el número no se acepta si ya está en otro pago (o parte) que no se anuló.
// En línea (pasarela) no aplica: la referencia la da la pasarela.
const { pool } = require('../config/db');
const { AppError } = require('./errores');

const CON_OPERACION = ['Yape', 'Plin', 'Transferencia'];
// Forma del número según el método (Yape y Plin solo números; la transferencia puede traer letras). Un número con
// todos los caracteres iguales (111111) no es real. La misma regla está en el panel (PagoEnPartes.jsx y repartidor.jsx).
const FORMA = {
  Yape: { re: /^\d{6,10}$/, texto: 'solo números, de 6 a 10' },
  Plin: { re: /^\d{6,12}$/, texto: 'solo números, de 6 a 12' },
  Transferencia: { re: /^[A-Z0-9]{6,20}$/, texto: 'números y letras, de 6 a 20' }
};

// Devuelve el número limpio (sin espacios ni guiones, en mayúsculas) o null si el método no lo usa
function limpiar(metodo, valor, { canal = 'Presencial', donde = '' } = {}) {
  if (canal !== 'Presencial' || !CON_OPERACION.includes(metodo)) return null;
  const v = String(valor === undefined || valor === null ? '' : valor).replace(/[\s-]/g, '').toUpperCase();
  if (!v) throw new AppError(`Escribe el número de operación del ${metodo}${donde} (sale en el comprobante que muestra la clienta).`);
  const forma = FORMA[metodo];
  if (!forma.re.test(v) || /^(.)\1+$/.test(v)) throw new AppError(`El número de operación del ${metodo}${donde} no es válido: ${forma.texto} (como sale en el comprobante).`);
  return v;
}

// Lanza AppError si alguno de los números ya se registró en otro pago que no se anuló
//   usos: [{ metodo, operacion }] (los que son null se ignoran)
async function noRepetidas(usos) {
  for (const { metodo, operacion } of usos) {
    if (!operacion) continue;
    const [[ya]] = await pool.query(
      `SELECT p.comprobante, p.id FROM pagos p WHERE p.estado <> 'Cancelado' AND p.metodo_pago = ? AND p.operacion = ?
       UNION ALL
       SELECT p.comprobante, p.id FROM pagos_partes pp JOIN pagos p ON p.id = pp.pago_id WHERE p.estado <> 'Cancelado' AND pp.metodo_pago = ? AND pp.operacion = ?
       LIMIT 1`, [metodo, operacion, metodo, operacion]);
    if (ya) throw new AppError(`Ese número de operación de ${metodo} ya se registró en el pago ${ya.comprobante || '#' + ya.id}. Revisa el comprobante de la clienta.`, 409);
  }
}

module.exports = { CON_OPERACION, FORMA, limpiar, noRepetidas };
