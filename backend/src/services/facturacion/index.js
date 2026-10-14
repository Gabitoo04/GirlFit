// =============================================
// GIRL FIT - Facturación electrónica SUNAT (modo seguro)
// =============================================
// FACTURACION_MODO en el .env (no se cambia desde la pantalla):
//   desactivado (por defecto) -> no se emite nada; los pagos solo llevan su nota de venta interna (NV-...).
//   pruebas    -> boletas en la cuenta DEMO del proveedor (Nubefact): no llegan a SUNAT ni valen como comprobante.
//   produccion -> boletas reales en SUNAT. Exige RUC real en Datos del Gimnasio y credenciales del proveedor.
// Reglas:
//   - Solo pagos "Pagado" desde FACTURACION_DESDE (no se emite nada del pasado sin querer).
//   - Un comprobante NUNCA se borra. Si se anula un pago que ya tiene boleta, se emite una NOTA DE CRÉDITO
//     (tipo 1: anulación de la operación) que la referencia; se envía cuando SUNAT ya aceptó la boleta.
//   - Si el proveedor no responde, el comprobante queda "Error" y se reintenta solo (cada 10 minutos).
const { pool } = require('../../config/db');
const { QueryTypes } = require('sequelize');
const sequelize = require('../../config/database');
const { FECHA, fechaLocal } = require('../../utils/constantes');

const MODOS = ['desactivado', 'pruebas', 'produccion'];
const PROVEEDORES = { nubefact: () => require('./nubefact'), simulado: () => require('./simulado') };
const SERIE = /^B[A-Z0-9]{3}$/;

function config() {
  const env = process.env;
  const modo = String(env.FACTURACION_MODO || 'desactivado').trim().toLowerCase();
  const proveedor = String(env.FACTURACION_PROVEEDOR || 'nubefact').trim().toLowerCase();
  const c = {
    modo, proveedor,
    desde: String(env.FACTURACION_DESDE || '').trim(),
    serie_boleta: String(env.FACTURACION_SERIE_BOLETA || 'B001').trim().toUpperCase(),
    serie_nota: String(env.FACTURACION_SERIE_NOTA || 'BC01').trim().toUpperCase(),
    primer_numero: Math.max(1, parseInt(env.FACTURACION_PRIMER_NUMERO, 10) || 1),
    igv: env.FACTURACION_IGV === undefined || env.FACTURACION_IGV === '' ? 18 : Number(env.FACTURACION_IGV),
    problemas: []
  };
  const p = c.problemas;
  if (!MODOS.includes(modo)) p.push(`FACTURACION_MODO "${modo}" no es válido (usa desactivado, pruebas o produccion).`);
  if (modo !== 'desactivado') {
    if (!PROVEEDORES[proveedor]) p.push(`FACTURACION_PROVEEDOR "${proveedor}" no existe (usa nubefact).`);
    if (!FECHA.test(c.desde)) p.push('Falta FACTURACION_DESDE (AAAA-MM-DD): fecha desde la que se emiten boletas.');
    if (!SERIE.test(c.serie_boleta) || !SERIE.test(c.serie_nota)) p.push('Las series deben tener 4 caracteres y empezar con B (por ejemplo B001 y BC01).');
    if (c.serie_boleta === c.serie_nota) p.push('La serie de boletas y la de notas de crédito deben ser distintas.');
    if (![0, 18].includes(c.igv)) p.push('FACTURACION_IGV debe ser 18 (gravado) o 0 (exonerado).');
    if (proveedor === 'nubefact' && (!env.NUBEFACT_RUTA || !env.NUBEFACT_TOKEN)) p.push('Faltan NUBEFACT_RUTA y NUBEFACT_TOKEN.');
  }
  if (modo === 'produccion') {
    if (proveedor === 'simulado') p.push('El proveedor simulado solo se permite en modo pruebas.');
    if (require('../configWebService').leerEmpresa().ejemplo) p.push('Guarda los Datos del Gimnasio (RUC y razón social reales) antes de emitir en producción.');
  }
  c.activo = modo !== 'desactivado' && p.length === 0;
  return c;
}

const proveedorDe = (nombre) => PROVEEDORES[nombre]();

// Siguiente número de la serie (dentro de una transacción; la llave única evita duplicados)
async function siguienteNumero(consulta, modo, tipo, serie, primero) {
  const [fila] = await consulta(
    'SELECT COALESCE(MAX(numero), 0) + 1 AS n FROM comprobantes_electronicos WHERE modo = ? AND tipo = ? AND serie = ? FOR UPDATE', [modo, tipo, serie]);
  return Math.max(fila.n, primero);
}

// 1) Reserva una boleta (estado Pendiente) para cada pago cobrado que aún no la tiene
async function reservarBoletas(c) {
  const [pagos] = await pool.query(
    `SELECT p.id, p.monto, p.concepto, c.documento, c.nombre, c.correo,
            (SELECT GROUP_CONCAT(CONCAT(d.cantidad, ' x ', pr.nombre) SEPARATOR ', ') FROM ventas v
               JOIN ventas_detalle d ON d.venta_id = v.id JOIN productos pr ON pr.id = d.producto_id WHERE v.pago_id = p.id) AS productos
     FROM pagos p JOIN clientes c ON c.id = p.cliente_id
     WHERE p.estado = 'Pagado' AND p.monto > 0 AND p.fecha_pago >= ?
       AND NOT EXISTS (SELECT 1 FROM comprobantes_electronicos ce WHERE ce.pago_id = p.id AND ce.tipo = 'Boleta' AND ce.modo = ?)
     ORDER BY p.fecha_pago, p.id LIMIT 50`, [c.desde, c.modo]);
  for (const p of pagos) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const consulta = async (sql, v) => (await conn.query(sql, v))[0];
      const numero = await siguienteNumero(consulta, c.modo, 'Boleta', c.serie_boleta, c.primer_numero);
      const descripcion = (p.productos ? `${p.concepto}: ${p.productos}` : p.concepto).slice(0, 250);
      await conn.query(
        `INSERT INTO comprobantes_electronicos (pago_id, tipo, modo, proveedor, serie, numero, cliente_documento, cliente_nombre, descripcion, total)
         VALUES (?, 'Boleta', ?, ?, ?, ?, ?, ?, ?, ?)`,
        [p.id, c.modo, c.proveedor, c.serie_boleta, numero, p.documento, p.nombre.slice(0, 150), descripcion, p.monto]);
      await conn.commit();
    } catch (e) {
      await conn.rollback();
      if (e.code !== 'ER_DUP_ENTRY') throw e; // otro proceso ya la reservó
    } finally { conn.release(); }
  }
  return pagos.length;
}

// Datos que necesita el proveedor para un comprobante guardado
async function documento(ce, c) {
  const [[pago]] = await pool.query(
    `SELECT c.correo, EXISTS(SELECT 1 FROM ventas v WHERE v.pago_id = p.id) AS es_venta
     FROM pagos p JOIN clientes c ON c.id = p.cliente_id WHERE p.id = ?`, [ce.pago_id]);
  let modifica = null;
  if (ce.modifica_id) [[modifica]] = await pool.query('SELECT serie, numero FROM comprobantes_electronicos WHERE id = ?', [ce.modifica_id]);
  return {
    tipo: ce.tipo, serie: ce.serie, numero: ce.numero, fecha: fechaLocal(),
    cliente: { tipo_documento: /^\d{8}$/.test(ce.cliente_documento) ? '1' : '4', documento: ce.cliente_documento, nombre: ce.cliente_nombre, correo: pago && pago.correo },
    descripcion: ce.descripcion, unidad: pago && pago.es_venta ? 'NIU' : 'ZZ',
    total: Number(ce.total), igv_porcentaje: c.igv, modifica, motivo: ce.motivo
  };
}

async function guardarResultado(id, r) {
  await pool.query(
    `UPDATE comprobantes_electronicos SET estado = ?, respuesta = ?, enlace_pdf = COALESCE(?, enlace_pdf), codigo_hash = COALESCE(?, codigo_hash),
            enviado_en = COALESCE(enviado_en, NOW()), intentos = intentos + 1 WHERE id = ?`,
    [r.estado, r.mensaje ? String(r.mensaje).slice(0, 500) : null, r.enlace_pdf, r.codigo_hash, id]);
}

// 2) Envía los pendientes (en orden) y consulta los que esperan respuesta de SUNAT
async function enviar(c) {
  const [lista] = await pool.query(
    `SELECT ce.*, b.estado AS estado_boleta FROM comprobantes_electronicos ce LEFT JOIN comprobantes_electronicos b ON b.id = ce.modifica_id
     WHERE ce.modo = ? AND ce.estado IN ('Pendiente', 'Error', 'Enviado') ORDER BY ce.id LIMIT 100`, [c.modo]);
  const cuenta = { enviados: 0, aceptados: 0, errores: 0 };
  const actual = {}; // estado nuevo de lo procesado en esta vuelta (una boleta recién aceptada libera su nota)
  for (const ce of lista) {
    const proveedor = proveedorDe(ce.proveedor);
    // Nota de crédito: espera a que SUNAT acepte la boleta. Si la boleta fue rechazada, no hace falta nota.
    const estadoBoleta = actual[ce.modifica_id] || ce.estado_boleta;
    if (ce.tipo === 'Nota de crédito' && estadoBoleta !== 'Aceptado') {
      if (estadoBoleta === 'Rechazado') {
        await pool.query("UPDATE comprobantes_electronicos SET estado = 'Rechazado', respuesta = 'No se envía: SUNAT rechazó la boleta, así que no hay nada que anular.' WHERE id = ?", [ce.id]);
      }
      continue;
    }
    try {
      const doc = await documento(ce, c);
      const r = ce.estado === 'Enviado' ? await proveedor.consultar(doc) : await proveedor.emitir(doc);
      if (r.encontrado === false) continue; // aún no aparece: se vuelve a consultar en la próxima vuelta
      await guardarResultado(ce.id, r);
      actual[ce.id] = r.estado;
      if (ce.estado !== 'Enviado') cuenta.enviados++;
      if (r.estado === 'Aceptado') cuenta.aceptados++;
    } catch (e) {
      cuenta.errores++;
      await pool.query("UPDATE comprobantes_electronicos SET estado = 'Error', respuesta = ?, intentos = intentos + 1 WHERE id = ?", [String(e.message).slice(0, 500), ce.id]);
      console.error(`[facturación] ${ce.tipo} ${ce.serie}-${ce.numero}: ${e.message}`);
      break; // se respeta el orden de los correlativos: se reintenta en la próxima vuelta
    }
  }
  return cuenta;
}

let procesando = null;
// Emite lo pendiente. Nunca lanza error (se llama desde tareas automáticas y después de cada anulación).
function procesar() {
  if (procesando) return procesando;
  procesando = (async () => {
    const c = config();
    if (!c.activo) return { activo: false, problemas: c.problemas, reservadas: 0, enviados: 0, aceptados: 0, errores: 0 };
    try {
      const reservadas = await reservarBoletas(c);
      return { activo: true, reservadas, ...(await enviar(c)) };
    } catch (e) {
      console.error('[facturación] Error:', e.message);
      return { activo: true, error: e.message };
    }
  })().finally(() => { procesando = null; });
  return procesando;
}

// Anulación de un pago (dentro de la transacción de anular): si tiene boleta, se agrega su nota de crédito.
// Nunca se borra ni modifica la boleta.
async function alAnular(pago, motivo, transaction) {
  const consulta = (sql, v) => sequelize.query(sql, { replacements: v, type: QueryTypes.SELECT, transaction });
  const boletas = await consulta(
    `SELECT b.* FROM comprobantes_electronicos b WHERE b.pago_id = ? AND b.tipo = 'Boleta' AND b.estado <> 'Rechazado'
       AND NOT EXISTS (SELECT 1 FROM comprobantes_electronicos n WHERE n.modifica_id = b.id)`, [pago.id]);
  const notas = [];
  for (const b of boletas) {
    const c = config();
    const numero = await siguienteNumero(consulta, b.modo, 'Nota de crédito', c.serie_nota, c.primer_numero);
    await sequelize.query(
      `INSERT INTO comprobantes_electronicos (pago_id, tipo, modo, proveedor, serie, numero, modifica_id, motivo, cliente_documento, cliente_nombre, descripcion, total)
       VALUES (?, 'Nota de crédito', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      { replacements: [pago.id, b.modo, b.proveedor, c.serie_nota, numero, b.id, String(motivo).slice(0, 255), b.cliente_documento, b.cliente_nombre, `Anulación de ${b.serie}-${b.numero}: ${b.descripcion}`.slice(0, 250), b.total], transaction });
    notas.push({ serie: c.serie_nota, numero, boleta: `${b.serie}-${b.numero}`, modo: b.modo });
  }
  return notas;
}

// Panel de Configuración: modo, problemas, resumen y últimos comprobantes
async function estado() {
  const c = config();
  const [resumen] = await pool.query('SELECT modo, tipo, estado, COUNT(*) AS cantidad FROM comprobantes_electronicos GROUP BY modo, tipo, estado');
  const [ultimos] = await pool.query(
    `SELECT ce.id, ce.tipo, ce.modo, ce.serie, ce.numero, ce.cliente_nombre, ce.total, ce.estado, ce.respuesta, ce.enlace_pdf, ce.intentos,
            ce.creado_en, ce.enviado_en, p.comprobante AS nota_venta, CONCAT(b.serie, '-', b.numero) AS modifica
     FROM comprobantes_electronicos ce JOIN pagos p ON p.id = ce.pago_id LEFT JOIN comprobantes_electronicos b ON b.id = ce.modifica_id
     ORDER BY ce.id DESC LIMIT 30`);
  return {
    modo: c.modo, proveedor: c.proveedor, activo: c.activo, problemas: c.problemas, desde: c.desde || null,
    series: { boleta: c.serie_boleta, nota: c.serie_nota }, igv: c.igv,
    resumen: resumen.map(r => ({ ...r, cantidad: Number(r.cantidad) })),
    ultimos: ultimos.map(u => ({ ...u, total: Number(u.total) }))
  };
}

// Comprobantes de un pago (para mostrarlos junto al pago)
async function delPago(pagoId) {
  const [filas] = await pool.query('SELECT tipo, modo, serie, numero, estado, enlace_pdf FROM comprobantes_electronicos WHERE pago_id = ? ORDER BY id', [pagoId]);
  return filas;
}

module.exports = { config, procesar, alAnular, estado, delPago };
