// =============================================
// GIRL FIT - Pago en partes (pedido del docente)
// =============================================
// En recepción una clienta puede pagar con varios métodos ("50 en Yape y 50 en efectivo"). El pago guarda el total
// con metodo_pago = 'Mixto' y cada parte va en pagos_partes. Solo presencial (en la web se paga con tarjeta).
// Los montos se comparan en céntimos enteros: 490.70 se guarda tal cual, sin redondeos.
const { AppError } = require('./errores');
const { METODOS_PAGO } = require('./constantes');
const operacion = require('./operacion');

const MAX_PARTES = 4;
const centimos = (n) => Math.round(Number(n) * 100);

// Revisa las partes de un pago mixto contra el total y devuelve [{ metodo_pago, monto }] listas para guardar
function validarPartes(partes, total, { canal = 'Presencial' } = {}) {
  if (canal !== 'Presencial') throw new AppError('El pago en partes es solo para cobros en recepción.');
  if (!Array.isArray(partes) || partes.length < 2) throw new AppError('Un pago en partes necesita al menos 2 partes.');
  if (partes.length > MAX_PARTES) throw new AppError(`Un pago en partes puede tener como máximo ${MAX_PARTES} partes.`);
  const { monto } = require('./validar');
  const limpias = partes.map((p, i) => {
    const metodo = String((p && p.metodo_pago) || '');
    if (!METODOS_PAGO.includes(metodo)) throw new AppError(`Elige el método de la parte ${i + 1}.`);
    return { metodo_pago: metodo, monto: monto(p.monto, { campo: `El monto de la parte ${i + 1}` }),
      operacion: operacion.limpiar(metodo, p.operacion, { canal, donde: ` de la parte ${i + 1}` }) };
  });
  if (new Set(limpias.map(p => p.metodo_pago)).size !== limpias.length) throw new AppError('Cada parte debe ser con un método distinto.');
  const suma = limpias.reduce((s, p) => s + centimos(p.monto), 0);
  const falta = centimos(total) - suma;
  if (falta !== 0) {
    const soles = (c) => `S/ ${(Math.abs(c) / 100).toFixed(2)}`;
    throw new AppError(falta > 0
      ? `Las partes suman ${soles(suma)}: faltan ${soles(falta)} para el total de ${soles(centimos(total))}.`
      : `Las partes suman ${soles(suma)}: pasan en ${soles(falta)} el total de ${soles(centimos(total))}.`);
  }
  return limpias;
}

// Método que se guarda en el pago, sus partes (null si es de un solo método) y el número de operación (Yape, Plin o
// transferencia en persona; en partes va en cada parte). Lanza AppError si algo no cuadra o si el número ya se usó.
//   opciones: { canal, operacion }
async function metodoYPartes(metodoPago, partes, total, opciones = {}) {
  let cobro;
  if (metodoPago !== 'Mixto') {
    if (!METODOS_PAGO.includes(metodoPago)) throw new AppError('Selecciona un método de pago válido.');
    cobro = { metodo: metodoPago, partes: null, operacion: operacion.limpiar(metodoPago, opciones.operacion, { canal: opciones.canal }) };
  } else {
    cobro = { metodo: 'Mixto', partes: validarPartes(partes, total, opciones), operacion: null };
  }
  await operacion.noRepetidas(cobro.partes ? cobro.partes.map(p => ({ metodo: p.metodo_pago, operacion: p.operacion })) : [{ metodo: cobro.metodo, operacion: cobro.operacion }]);
  return cobro;
}

// Guarda las partes de un pago ya creado (con la misma conexión o transacción que creó el pago)
//   ejecutar(sql, params) -> promesa (pool.query, conn.query o sequelize.query con replacements)
async function guardarPartes(ejecutar, pagoId, partes) {
  if (!partes || !partes.length) return;
  for (const p of partes) {
    await ejecutar('INSERT INTO pagos_partes (pago_id, metodo_pago, monto, operacion) VALUES (?, ?, ?, ?)', [pagoId, p.metodo_pago, p.monto, p.operacion || null]);
  }
}

// SQL: los pagos "por método", una fila por parte (un pago mixto aparece una vez por cada método con su monto).
// Para la caja, los reportes y Auditoría: FROM ${PAGOS_POR_METODO} p (mismas columnas que pagos, p.id se repite).
const PAGOS_POR_METODO = `(SELECT p.id, p.cliente_id, p.membresia_id, p.concepto, p.canal, p.estado, p.comprobante, p.fecha_pago,
    p.registrado_por, p.repartidor_id, p.rendicion_id, p.anulado_motivo, p.anulado_por, p.anulado_en,
    COALESCE(pp.metodo_pago, p.metodo_pago) AS metodo_pago, COALESCE(pp.monto, p.monto) AS monto
  FROM pagos p LEFT JOIN pagos_partes pp ON pp.pago_id = p.id)`;

// SQL: texto del método para mostrar ("Yape S/ 50.00 (op. 123456) + Efectivo S/ 50.00"); NULL si no es mixto.
// alias = nombre de la tabla pagos en la consulta (p, o `Pago` en las de Sequelize)
const detalleMetodo = (alias = 'p') => `(SELECT GROUP_CONCAT(CONCAT(pp.metodo_pago, ' S/ ', FORMAT(pp.monto, 2), IF(pp.operacion IS NULL, '', CONCAT(' (op. ', pp.operacion, ')'))) ORDER BY pp.id SEPARATOR ' + ')
  FROM pagos_partes pp WHERE pp.pago_id = ${alias}.id)`;

module.exports = { MAX_PARTES, validarPartes, metodoYPartes, guardarPartes, PAGOS_POR_METODO, detalleMetodo };
