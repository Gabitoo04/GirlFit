// =============================================
// GIRL FIT - Facturación electrónica SUNAT (modo seguro)
// =============================================
// Modo (Configuración → Comprobantes, o FACTURACION_MODO en el .env si nunca se guardó en el panel):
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

// Lo guardado en Configuración → Comprobantes manda; si nunca se guardó, se usa el .env (FACTURACION_*).
function config() {
  const env = process.env;
  const panel = require('../configWebService').leerComprobantes().boleta;
  const modo = String(panel ? panel.modo : (env.FACTURACION_MODO || 'desactivado')).trim().toLowerCase();
  const proveedor = String(env.FACTURACION_PROVEEDOR || 'nubefact').trim().toLowerCase();
  const c = panel ? {
    modo, proveedor, desde: panel.desde, serie_boleta: panel.serie_boleta, serie_nota: panel.serie_nota,
    primer_numero: panel.primer_numero, igv: panel.igv, origen: 'panel', problemas: [],
    emision: panel.emision || 'automatica', facturas: !!panel.facturas, serie_factura: panel.serie_factura || 'F001',
    serie_nota_factura: panel.serie_nota_factura || 'FC01', dias_canje: panel.dias_canje || 7
  } : {
    // Instalaciones que solo tienen el .env: como siempre (boleta automática), sin facturas
    emision: 'automatica', facturas: false, serie_factura: 'F001', serie_nota_factura: 'FC01', dias_canje: 7,
    modo, proveedor,
    desde: String(env.FACTURACION_DESDE || '').trim(),
    serie_boleta: String(env.FACTURACION_SERIE_BOLETA || 'B001').trim().toUpperCase(),
    serie_nota: String(env.FACTURACION_SERIE_NOTA || 'BC01').trim().toUpperCase(),
    primer_numero: Math.max(1, parseInt(env.FACTURACION_PRIMER_NUMERO, 10) || 1),
    igv: env.FACTURACION_IGV === undefined || env.FACTURACION_IGV === '' ? 18 : Number(env.FACTURACION_IGV),
    origen: 'env', problemas: []
  };
  const p = c.problemas;
  if (!MODOS.includes(modo)) p.push(`FACTURACION_MODO "${modo}" no es válido (usa desactivado, pruebas o produccion).`);
  if (modo !== 'desactivado') {
    if (!PROVEEDORES[proveedor]) p.push(`FACTURACION_PROVEEDOR "${proveedor}" no existe (usa nubefact).`);
    if (!FECHA.test(c.desde)) p.push('Falta la fecha desde la que se emiten boletas.');
    if (!SERIE.test(c.serie_boleta) || !SERIE.test(c.serie_nota)) p.push('Las series deben tener 4 caracteres y empezar con B (por ejemplo B001 y BC01).');
    if (![0, 18].includes(c.igv)) p.push('El IGV debe ser 18 % (gravado) o 0 % (exonerado).');
    if (proveedor === 'nubefact' && (!env.NUBEFACT_RUTA || !env.NUBEFACT_TOKEN)) p.push('Falta conectar el proveedor de boletas: NUBEFACT_RUTA y NUBEFACT_TOKEN en el .env del servidor (los pone quien instala el sistema).');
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
       AND NOT EXISTS (SELECT 1 FROM comprobantes_electronicos ce WHERE ce.pago_id = p.id AND ce.tipo IN ('Boleta', 'Factura') AND ce.modo = ?)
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
  if (ce.modifica_id) [[modifica]] = await pool.query('SELECT tipo, serie, numero FROM comprobantes_electronicos WHERE id = ?', [ce.modifica_id]);
  return {
    tipo: ce.tipo, serie: ce.serie, numero: ce.numero, fecha: fechaLocal(),
    // Tipo de documento SUNAT: 6 = RUC, 1 = DNI, 4 = carné de extranjería
    cliente: { tipo_documento: /^\d{11}$/.test(ce.cliente_documento) ? '6' : /^\d{8}$/.test(ce.cliente_documento) ? '1' : '4', documento: ce.cliente_documento,
      nombre: ce.cliente_nombre, direccion: ce.cliente_direccion || '', correo: pago && pago.correo },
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
      const reservadas = c.emision === 'automatica' ? await reservarBoletas(c) : 0; // a pedido: solo los canjes
      const r = { activo: true, reservadas, ...(await enviar(c)) };
      // El estado de la boleta o factura cambió: Pagos e Historial de ventas se actualizan solos
      if (reservadas || r.enviados || r.aceptados || r.errores) require('../../sockets/web').avisarWeb(['cuentas']);
      return r;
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
    `SELECT b.* FROM comprobantes_electronicos b WHERE b.pago_id = ? AND b.tipo IN ('Boleta', 'Factura') AND b.estado <> 'Rechazado'
       AND NOT EXISTS (SELECT 1 FROM comprobantes_electronicos n WHERE n.modifica_id = b.id)`, [pago.id]);
  const notas = [];
  for (const b of boletas) {
    const c = config();
    const serie = b.tipo === 'Factura' ? c.serie_nota_factura : c.serie_nota; // la nota de una factura va en serie F
    const numero = await siguienteNumero(consulta, b.modo, 'Nota de crédito', serie, b.tipo === 'Factura' ? 1 : c.primer_numero);
    await sequelize.query(
      `INSERT INTO comprobantes_electronicos (pago_id, tipo, modo, proveedor, serie, numero, modifica_id, motivo, cliente_documento, cliente_nombre, cliente_direccion, descripcion, total)
       VALUES (?, 'Nota de crédito', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      { replacements: [pago.id, b.modo, b.proveedor, serie, numero, b.id, String(motivo).slice(0, 255), b.cliente_documento, b.cliente_nombre, b.cliente_direccion, `Anulación de ${b.serie}-${b.numero}: ${b.descripcion}`.slice(0, 250), b.total], transaction });
    notas.push({ serie, numero, boleta: `${b.serie}-${b.numero}`, modo: b.modo });
  }
  return notas;
}

// ---------- Canje de la nota de venta por boleta o factura ----------
// Cada pago lleva su nota de venta. Si la clienta la pide, recepción la canjea por una boleta (DNI) o una factura
// (RUC): se reserva el número, se envía al proveedor al instante y la nota de venta queda ligada al comprobante.
// Solo pagos cobrados de este mes y de hasta dias_canje días (el comprobante va en el mes de la venta para el IGV).
// Una nota se canjea una sola vez; para cambiar boleta por factura se anula el pago (sale la nota de crédito).
const { AppError } = require('../../utils/errores');
const DOC_BOLETA = /^(\d{8}|[A-Z0-9]{9,12})$/; // DNI o carné de extranjería / pasaporte
const RUC = /^(10|15|17|20)\d{9}$/;
const limpiar = (t, max) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, max);

// Lo que el panel necesita para ofrecer el canje de un pago (o por qué no se puede)
async function puedeCanjear(pago, c = config()) {
  if (!c.activo) return 'Las boletas electrónicas no están encendidas (Configuración → Comprobantes).';
  if (pago.estado !== 'Pagado') return 'Solo se canjea un pago cobrado.';
  if (!(Number(pago.monto) > 0)) return 'Un pago de S/ 0 no lleva comprobante.';
  const hoy = fechaLocal();
  if (pago.fecha < c.desde) return `Las boletas se emiten desde el ${c.desde.split('-').reverse().join('/')}.`;
  if (pago.fecha.slice(0, 7) !== hoy.slice(0, 7)) return 'Solo se canjean notas de venta de este mes (el comprobante debe ir en el mes de la venta).';
  const dias = Math.round((new Date(hoy) - new Date(pago.fecha)) / 86400000);
  if (dias > c.dias_canje) return `Solo se canjean notas de venta de hasta ${c.dias_canje} día(s) de antigüedad.`;
  return null;
}

// Valida el pedido de canje y arma los datos del comprobante (lo usan la vista previa y el canje)
async function datosCanje(consulta, pagoId, d, c, bloquear) {
  const tipo = d.tipo === 'Factura' ? 'Factura' : d.tipo === 'Boleta' ? 'Boleta' : null;
  if (!tipo) throw new AppError('Elige si es boleta o factura.');
  if (tipo === 'Factura' && c.activo && !c.facturas) throw new AppError('Las facturas no están habilitadas (Configuración → Comprobantes).');
  const [p] = await consulta(
    `SELECT p.id, p.monto, p.concepto, p.estado, p.comprobante, DATE_FORMAT(p.fecha_pago, '%Y-%m-%d') AS fecha, c.documento, c.nombre,
            EXISTS(SELECT 1 FROM ventas v WHERE v.pago_id = p.id) AS es_venta,
            (SELECT GROUP_CONCAT(CONCAT(d.cantidad, ' x ', pr.nombre) SEPARATOR ', ') FROM ventas v
               JOIN ventas_detalle d ON d.venta_id = v.id JOIN productos pr ON pr.id = d.producto_id WHERE v.pago_id = p.id) AS productos
     FROM pagos p JOIN clientes c ON c.id = p.cliente_id WHERE p.id = ?${bloquear ? ' FOR UPDATE' : ''}`, [pagoId]);
  if (!p) throw new AppError('No se encontró el pago.', 404);
  const motivo = await puedeCanjear(p, c);
  if (motivo) throw new AppError(motivo);
  const [ya] = await consulta(
    "SELECT tipo, serie, numero FROM comprobantes_electronicos WHERE pago_id = ? AND modo = ? AND tipo IN ('Boleta', 'Factura') AND estado <> 'Rechazado' LIMIT 1",
    [p.id, c.modo]);
  if (ya) throw new AppError(`Esta nota de venta ya se canjeó por la ${ya.tipo.toLowerCase()} ${ya.serie}-${ya.numero}.`, 409);

  let documento, nombre, direccion = null;
  if (tipo === 'Factura') {
    documento = limpiar(d.documento, 11);
    if (!RUC.test(documento)) throw new AppError('El RUC debe tener 11 números y empezar con 10, 15, 17 o 20.');
    nombre = limpiar(d.nombre, 150).toUpperCase();
    direccion = limpiar(d.direccion, 255);
    if (nombre.length < 3) throw new AppError('Escribe la razón social de la empresa.');
    if (direccion.length < 5) throw new AppError('Escribe la dirección fiscal de la empresa.');
  } else {
    // Por defecto, a nombre de la clienta; puede ir a nombre de otra persona (por ejemplo, quien paga)
    documento = limpiar(d.documento, 12).toUpperCase() || p.documento;
    nombre = limpiar(d.nombre, 150) || (documento === p.documento ? p.nombre : '');
    if (!DOC_BOLETA.test(documento)) throw new AppError('El documento debe ser un DNI de 8 números o un carné de extranjería.');
    if (nombre.length < 3) throw new AppError('Escribe el nombre de la persona.');
  }
  const serie = tipo === 'Factura' ? c.serie_factura : c.serie_boleta;
  const descripcion = (p.productos ? `${p.concepto}: ${p.productos}` : p.concepto).slice(0, 250);
  return { p, tipo, documento, nombre, direccion, serie, descripcion };
}

// Montos como los calcula el proveedor: el precio ya incluye el IGV
function montos(total, igvPorcentaje) {
  const base = igvPorcentaje > 0 ? Math.round((total / (1 + igvPorcentaje / 100)) * 100) / 100 : total;
  return { base, igv: Math.round((total - base) * 100) / 100, total };
}

// Vista previa: el comprobante tal como se enviará (el número es el que le tocaría ahora; se confirma al emitir)
async function vistaPrevia(pagoId, d = {}) {
  const c = config();
  const consulta = async (sql, v) => (await pool.query(sql, v))[0];
  const x = await datosCanje(consulta, pagoId, d, c, false);
  const numero = await siguienteNumero(consulta, c.modo, x.tipo, x.serie, x.tipo === 'Factura' ? 1 : c.primer_numero);
  const empresa = require('../configWebService').leerEmpresa();
  return {
    tipo: x.tipo, serie: x.serie, numero, comprobante: `${x.serie}-${numero}`, fecha: fechaLocal(), modo: c.modo,
    nota_venta: x.p.comprobante,
    emisor: { razon_social: empresa.razon_social, ruc: empresa.ruc, direccion: empresa.direccion, telefono: empresa.telefono, correo: empresa.correo, ejemplo: empresa.ejemplo },
    cliente: { tipo_documento: x.tipo === 'Factura' ? 'RUC' : /^\d{8}$/.test(x.documento) ? 'DNI' : 'C.E.', documento: x.documento, nombre: x.nombre, direccion: x.direccion },
    items: [{ cantidad: 1, unidad: x.p.es_venta ? 'Unidad' : 'Servicio', descripcion: x.descripcion, total: Number(x.p.monto) }],
    igv_porcentaje: c.igv, ...montos(Number(x.p.monto), c.igv)
  };
}

async function canjear(pagoId, d = {}, usuarioId = null) {
  const c = config();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const consulta = async (sql, v) => (await conn.query(sql, v))[0];
    const x = await datosCanje(consulta, pagoId, d, c, true);
    const numero = await siguienteNumero(consulta, c.modo, x.tipo, x.serie, x.tipo === 'Factura' ? 1 : c.primer_numero);
    await conn.query(
      `INSERT INTO comprobantes_electronicos (pago_id, tipo, modo, proveedor, serie, numero, cliente_documento, cliente_nombre, cliente_direccion, descripcion, total, canjeado_por)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [x.p.id, x.tipo, c.modo, c.proveedor, x.serie, numero, x.documento, x.nombre, x.direccion, x.descripcion, x.p.monto, usuarioId]);
    await conn.commit();
    procesar(); // se envía al proveedor al instante (si no responde, se reintenta cada 10 minutos)
    return { tipo: x.tipo, serie: x.serie, numero, comprobante: `${x.serie}-${numero}`, nota_venta: x.p.comprobante, cliente: x.nombre, documento: x.documento, total: Number(x.p.monto) };
  } catch (e) {
    await conn.rollback();
    if (e.code === 'ER_DUP_ENTRY') throw new AppError('Este pago ya tuvo ese tipo de comprobante y fue rechazado por SUNAT: anula el pago y vuelve a cobrarlo.', 409);
    throw e;
  } finally { conn.release(); }
}

// Listas de pagos del panel: a cada pago su boleta o factura (si tiene) y si se puede canjear ahora
async function marcarPagos(pagos) {
  if (!pagos.length) return pagos;
  const c = config();
  const [filas] = await pool.query(
    `SELECT pago_id, tipo, serie, numero, estado, enlace_pdf FROM comprobantes_electronicos
     WHERE pago_id IN (?) AND tipo IN ('Boleta', 'Factura') ORDER BY id`, [pagos.map(p => p.id)]);
  const de = new Map(filas.filter(f => f.estado !== 'Rechazado' || !filas.some(o => o.pago_id === f.pago_id && o.estado !== 'Rechazado')).map(f => [f.pago_id, f]));
  for (const p of pagos) {
    const e = de.get(p.id);
    p.electronico = e ? { tipo: e.tipo, comprobante: `${e.serie}-${e.numero}`, estado: e.estado, enlace_pdf: e.enlace_pdf } : null;
    const fecha = p.fecha_pago instanceof Date ? fechaLocal(p.fecha_pago) : String(p.fecha_pago || '').slice(0, 10);
    p.canjeable = c.activo && (!e || e.estado === 'Rechazado') && !(await puedeCanjear({ ...p, fecha }, c));
  }
  return pagos;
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
    series: { boleta: c.serie_boleta, nota: c.serie_nota, factura: c.facturas ? c.serie_factura : null, nota_factura: c.facturas ? c.serie_nota_factura : null },
    igv: c.igv, emision: c.emision, facturas: c.facturas, dias_canje: c.dias_canje,
    resumen: resumen.map(r => ({ ...r, cantidad: Number(r.cantidad) })),
    ultimos: ultimos.map(u => ({ ...u, total: Number(u.total) }))
  };
}

// Comprobantes de un pago (para mostrarlos junto al pago)
async function delPago(pagoId) {
  const [filas] = await pool.query('SELECT tipo, modo, serie, numero, estado, enlace_pdf FROM comprobantes_electronicos WHERE pago_id = ? ORDER BY id', [pagoId]);
  return filas;
}

module.exports = { config, procesar, alAnular, estado, delPago, canjear, puedeCanjear, marcarPagos, vistaPrevia };
