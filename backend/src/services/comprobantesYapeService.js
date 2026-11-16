// =============================================
// GIRL FIT - Comprobantes de Yape de pagos pendientes (app -> recepción)
// =============================================
// Recepción anota un pago como Pendiente (la socia debe ese monto). La socia yapea al número del gimnasio (Gestión de
// Tienda → Contacto) y desde la app sube la captura con el número de operación. Recepción lo revisa en Pagos:
//   - Aprobar: el pago pasa a Pagado con Yape (nota de venta NV-...), entra a la caja de hoy y guarda el número de
//     operación (que no se puede repetir en otro pago: la misma captura no sirve dos veces).
//   - Rechazar: con el motivo; la socia lo ve en la app y puede subir otro.
// Solo sirve para pagos pendientes anotados en el gimnasio (no los en línea en revisión ni los pedidos que se pagan
// al recibir). La captura se guarda sin datos ocultos (EXIF) y fuera de las carpetas públicas.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const numeros = require('../utils/operacion');

const carpeta = () => process.env.COMPROBANTES_YAPE_DIR || path.join(__dirname, '../../datos-privados/comprobantes-yape');
const rutaDe = (archivo) => path.join(carpeta(), path.basename(archivo));
const avisarCambio = () => require('../sockets/web').avisarWeb(['cuentas', 'comprobantes']);

// ¿Este pago acepta un comprobante de Yape? (de la socia, pendiente, anotado en el gimnasio y que no es un pedido
// que se paga al recibir)
const PAGO_ELEGIBLE = `p.estado = 'Pendiente' AND p.canal = 'Presencial' AND p.metodo_pago <> 'Mixto'
  AND NOT EXISTS (SELECT 1 FROM ventas v WHERE v.pago_id = p.id AND v.contraentrega = 1)`;

// Para el historial de pagos de la app: estado del último comprobante de cada pago (y si puede subir uno)
async function estadoDePagos(clienteId, pagoIds) {
  if (!pagoIds.length) return new Map();
  const [elegibles] = await pool.query(`SELECT p.id FROM pagos p WHERE p.cliente_id = ? AND p.id IN (?) AND ${PAGO_ELEGIBLE}`, [clienteId, pagoIds]);
  const [ultimos] = await pool.query(
    `SELECT c.pago_id, c.estado, c.motivo FROM comprobantes_yape c
      WHERE c.cliente_id = ? AND c.pago_id IN (?) AND c.id = (SELECT MAX(c2.id) FROM comprobantes_yape c2 WHERE c2.pago_id = c.pago_id)`, [clienteId, pagoIds]);
  const mapa = new Map();
  for (const e of elegibles) mapa.set(e.id, { puede_subir: true, comprobante: null });
  for (const u of ultimos) {
    const m = mapa.get(u.pago_id) || { puede_subir: false };
    mapa.set(u.pago_id, { ...m, puede_subir: m.puede_subir && u.estado !== 'En revisión', comprobante: { estado: u.estado, motivo: u.motivo } });
  }
  return mapa;
}

// La socia sube la captura (buffer) del Yape de su pago pendiente con el número de operación
async function subir(clienteId, pagoId, buffer, operacion) {
  const op = numeros.limpiar('Yape', operacion);
  const [[p]] = await pool.query(`SELECT p.id, p.monto, p.concepto FROM pagos p WHERE p.id = ? AND p.cliente_id = ? AND ${PAGO_ELEGIBLE}`, [Number(pagoId) || 0, clienteId]);
  if (!p) throw new AppError('Ese pago ya no está pendiente o no acepta comprobante por la app.', 404);
  if (!Buffer.isBuffer(buffer) || buffer.length < 100) throw new AppError('No llegó la captura del Yape.');
  await numeros.noRepetidas([{ metodo: 'Yape', operacion: op }]);
  let imagen;
  try {
    imagen = await require('sharp')(buffer, { failOn: 'error' }).rotate()
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
  } catch (e) {
    throw new AppError('Esa imagen no se pudo leer. Sube la captura del Yape en JPG o PNG.');
  }
  const archivo = crypto.randomBytes(16).toString('hex') + '.jpg';
  fs.mkdirSync(carpeta(), { recursive: true });
  const id = await require('../utils/candado').conCandado(`comprobante-yape:${p.id}`, async () => {
    const [[enRevision]] = await pool.query("SELECT id FROM comprobantes_yape WHERE pago_id = ? AND estado = 'En revisión'", [p.id]);
    if (enRevision) throw new AppError('Ya enviaste un comprobante para este pago. Recepción lo está revisando.', 409);
    // El mismo número de operación ya enviado en otro comprobante que sigue en revisión
    const [[mismo]] = await pool.query("SELECT id FROM comprobantes_yape WHERE operacion = ? AND estado = 'En revisión'", [op]);
    if (mismo) throw new AppError('Ese número de operación ya se envió en otro comprobante.', 409);
    fs.writeFileSync(rutaDe(archivo), imagen);
    try {
      const [r] = await pool.query('INSERT INTO comprobantes_yape (pago_id, cliente_id, archivo, operacion) VALUES (?, ?, ?, ?)', [p.id, clienteId, archivo, op]);
      return r.insertId;
    } catch (e) { fs.rmSync(rutaDe(archivo), { force: true }); throw e; }
  });
  const [[c]] = await pool.query('SELECT nombre, nombres, apellidos FROM clientes WHERE id = ?', [clienteId]);
  const nombre = (c && (c.nombres || c.nombre || '').trim().split(/\s+/)[0]) || 'Una clienta';
  await require('./notificacionesService').crear({
    tipo: 'comprobante', titulo: `${nombre} subió su comprobante de Yape`, detalle: `${p.concepto} · S/ ${Number(p.monto).toFixed(2)} · Op. ${op}`,
    opcion: 'pagos', enlace: '/pagos', clave: `comprobante:${id}`
  });
  avisarCambio();
  return { id, estado: 'En revisión' };
}

// ---------- Recepción (Pagos) ----------
async function listar({ estado = 'En revisión' } = {}) {
  const est = ['En revisión', 'Aprobado', 'Rechazado'].includes(estado) ? estado : 'En revisión';
  const [filas] = await pool.query(
    `SELECT c.id, c.pago_id, c.operacion, c.estado, c.motivo, DATE_FORMAT(c.creado_en, '%Y-%m-%d %H:%i') AS fecha,
            p.concepto, p.monto, p.comprobante, cl.nombre AS cliente, u.nombre AS revisado_por
       FROM comprobantes_yape c JOIN pagos p ON p.id = c.pago_id JOIN clientes cl ON cl.id = c.cliente_id
       LEFT JOIN usuarios u ON u.id = c.revisado_por
      WHERE c.estado = ? ORDER BY c.creado_en ${est === 'En revisión' ? 'ASC' : 'DESC'} LIMIT 100`, [est]);
  return filas.map(f => ({ ...f, monto: Number(f.monto) }));
}

async function imagen(id) {
  const [[c]] = await pool.query('SELECT archivo FROM comprobantes_yape WHERE id = ?', [Number(id) || 0]);
  if (!c) return null;
  const ruta = rutaDe(c.archivo);
  return fs.existsSync(ruta) ? ruta : null;
}

async function porRevisar(id) {
  const [[c]] = await pool.query("SELECT * FROM comprobantes_yape WHERE id = ?", [Number(id) || 0]);
  if (!c) throw new AppError('Comprobante no encontrado.', 404);
  if (c.estado !== 'En revisión') throw new AppError(`Este comprobante ya fue ${c.estado === 'Aprobado' ? 'aprobado' : 'rechazado'}.`, 409);
  return c;
}

// Aprobar: el pago pasa a Pagado con Yape y el número de operación (mismas reglas que cobrarlo en recepción)
async function aprobar(id, usuarioId) {
  const c = await porRevisar(id);
  const r = await require('./pagoService').update(c.pago_id, { estado: 'Pagado', metodo_pago: 'Yape', operacion: c.operacion }, usuarioId);
  if (!r) throw new AppError('El pago ya no existe.', 404);
  await pool.query("UPDATE comprobantes_yape SET estado = 'Aprobado', revisado_por = ?, revisado_en = NOW() WHERE id = ? AND estado = 'En revisión'", [usuarioId || null, c.id]);
  avisarCambio();
  return { pago: r.pago, antes: r.antes, comprobante: c };
}

async function rechazar(id, motivo, usuarioId) {
  const c = await porRevisar(id);
  const m = String(motivo || '').trim();
  if (m.length < 5) throw new AppError('Escribe el motivo para que la socia sepa qué corregir (mínimo 5 caracteres).');
  await pool.query("UPDATE comprobantes_yape SET estado = 'Rechazado', motivo = ?, revisado_por = ?, revisado_en = NOW() WHERE id = ? AND estado = 'En revisión'",
    [m.slice(0, 200), usuarioId || null, c.id]);
  avisarCambio();
  return { comprobante: c, motivo: m };
}

module.exports = { estadoDePagos, subir, listar, imagen, aprobar, rechazar, PAGO_ELEGIBLE };
