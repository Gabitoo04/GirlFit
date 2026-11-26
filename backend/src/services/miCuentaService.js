// =============================================
// GIRL FIT - "Mi cuenta" de las clientas (página web y app)
// =============================================
// Ingreso con DNI o correo + una contraseña que crea la propia clienta (o el apoderado de una menor).
// La primera vez, y si la olvida, confirma que es ella con un código de 6 dígitos al correo registrado: así nadie
// que conozca su DNI puede crearle la contraseña. Después entra solo con la contraseña (y con "mantener mi
// sesión", ni eso). La sesión guarda las cuentas que puede ver (req.session.cuentas): la propia y la de las
// menores de las que es apoderado. Solo ve ESOS datos.
const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const validar = require('../utils/validar');
const verificacion = require('./verificacionCorreoService');
const { fechaLocal } = require('../utils/constantes');

const MAX_INTENTOS = 5;      // contraseñas equivocadas seguidas...
const BLOQUEO_MINUTOS = 15;  // ...bloquean el ingreso este tiempo (o hasta crear una nueva con el código)

// g***a@gmail.com: se muestra a dónde llegó el código sin revelar el correo completo
function enmascarar(correo) {
  const [usuario, dominio] = String(correo).split('@');
  return `${usuario[0]}${'*'.repeat(Math.max(1, usuario.length - 2))}${usuario.length > 1 ? usuario.slice(-1) : ''}@${dominio}`;
}

// Documento de quien ingresa: DNI de la socia o DNI/CE del apoderado
function documentoValido(v) {
  const d = String(v || '').trim().replace(/[\s-]/g, '').toUpperCase();
  if (!/^[A-Z0-9]{8,12}$/.test(d)) throw new AppError('Escribe tu DNI (8 dígitos), carné de extranjería o tu correo.');
  return d;
}

// "usuario" es el DNI o el correo que escribió -> documento de esa persona
async function documentoDe(usuario) {
  const texto = String(usuario || '').trim();
  if (!texto.includes('@')) return documentoValido(texto);
  const correo = texto.toLowerCase();
  const [filas] = await pool.query(
    `SELECT documento AS doc FROM clientes WHERE LOWER(correo) = ? AND estado = 'Activo'
     UNION SELECT apoderado_documento FROM clientes WHERE LOWER(apoderado_correo) = ? AND estado = 'Activo' AND apoderado_documento IS NOT NULL`,
    [correo, correo]);
  const docs = [...new Set(filas.map(f => String(f.doc || '').toUpperCase()).filter(Boolean))];
  if (docs.length > 1) throw new AppError('Ese correo lo usan varias personas del gimnasio: ingresa con tu DNI.', 409);
  if (!docs.length) throw new AppError('No encontramos una socia o apoderado con ese correo. Prueba con tu DNI o acércate a recepción.', 404);
  return docs[0];
}

// ¿A qué cuentas puede entrar esta persona? Su propia cuenta (si es socia) y la de las menores de las que es
// apoderado. destino: su correo registrado (para el código de la primera vez o si olvidó la contraseña).
async function cuentasDe(documento) {
  const doc = documentoValido(documento);
  const [[propia]] = await pool.query("SELECT id, correo FROM clientes WHERE documento = ? AND estado = 'Activo'", [doc]);
  const [menores] = await pool.query(
    "SELECT id, apoderado_correo FROM clientes WHERE apoderado_documento = ? AND estado = 'Activo' ORDER BY nombre", [doc]);
  const ids = [...(propia ? [propia.id] : []), ...menores.map(m => m.id)];
  const destino = (propia && propia.correo) || (menores.find(m => m.apoderado_correo) || {}).apoderado_correo || null;
  return { documento: doc, ids, destino };
}

async function persona(usuario) {
  const c = await cuentasDe(await documentoDe(usuario));
  if (!c.ids.length) throw new AppError('No encontramos una socia o apoderado con ese DNI. Si eres socia, acércate a recepción.', 404);
  return c;
}

// Primera vez u olvidó su contraseña: código al correo registrado
async function solicitarCodigo({ usuario }, ip) {
  const { documento, destino } = await persona(usuario);
  if (!destino) throw new AppError('No tienes un correo registrado. Acércate a recepción para agregarlo y podrás crear tu contraseña.', 409);
  const { vence_minutos } = await verificacion.solicitar(destino, ip, { publico: true });
  const [[clave]] = await pool.query('SELECT id FROM mi_cuenta_claves WHERE documento = ?', [documento]);
  return { correo: enmascarar(destino), vence_minutos, tiene_clave: !!clave };
}

// Con el código correcto crea (o cambia) su contraseña. Los celulares que tenían la sesión guardada dejan de
// entrar solos: si alguien la tenía abierta sin permiso, pierde el acceso.
async function crearClave({ usuario, codigo, password }) {
  const contrasena = validar.contrasena(password);
  const { documento, ids, destino } = await persona(usuario);
  if (!destino) throw new AppError('No tienes un correo registrado. Acércate a recepción.', 409);
  await verificacion.verificar(destino, codigo);
  const hash = await bcrypt.hash(contrasena, 10);
  await pool.query(
    `INSERT INTO mi_cuenta_claves (documento, password_hash) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), intentos_fallidos = 0, bloqueado_hasta = NULL, cambiado_en = NOW()`,
    [documento, hash]);
  await pool.query('DELETE FROM mi_cuenta_dispositivos WHERE documento = ?', [documento]);
  return { documento, ids };
}

// DNI o correo de una socia que pidió eliminar su cuenta y aún está dentro de los 30 días (puede recuperarla)
async function documentoPendiente(usuario) {
  const texto = String(usuario || '').trim();
  const condicion = "estado = 'Inactivo' AND eliminacion_pedida_en > NOW() - INTERVAL 30 DAY";
  const [[f]] = texto.includes('@')
    ? await pool.query(`SELECT documento FROM clientes WHERE LOWER(correo) = ? AND ${condicion} LIMIT 1`, [texto.toLowerCase()])
    : await pool.query(`SELECT documento FROM clientes WHERE documento = ? AND ${condicion} LIMIT 1`, [texto.toUpperCase()]);
  return f ? f.documento : null;
}

// DNI o correo + contraseña -> cuentas que puede ver (el controlador las guarda en la sesión). Si había pedido
// eliminar su cuenta y no pasaron 30 días, al ingresar la recupera (como en Facebook): recuperada = true.
async function ingresar({ usuario, password }) {
  const INCORRECTO = 'DNI, correo o contraseña incorrectos.';
  let c;
  try { c = await persona(usuario); } catch (e) {
    if (e.status === 409) throw e; // correo compartido: que use su DNI
    const pendiente = await documentoPendiente(usuario);
    if (!pendiente) throw new AppError(INCORRECTO, 401);
    c = { documento: pendiente, ids: [] };
  }
  const [[clave]] = await pool.query(
    `SELECT id, password_hash, intentos_fallidos,
            IF(bloqueado_hasta > NOW(), CEIL(TIMESTAMPDIFF(SECOND, NOW(), bloqueado_hasta) / 60), 0) AS faltan
     FROM mi_cuenta_claves WHERE documento = ?`, [c.documento]);
  if (!clave) throw new AppError('Necesitas crear una contraseña nueva: toca el botón para crear tu contraseña y te enviamos un código a tu correo.', 409, { sin_clave: true });
  if (Number(clave.faltan) > 0) throw new AppError(`Demasiados intentos. Espera ${clave.faltan} min o crea una contraseña nueva con "Crear o recuperar mi contraseña".`, 429);
  if (!(await bcrypt.compare(String(password || ''), clave.password_hash))) {
    // Se suma y se decide el bloqueo en la BD, en un solo paso (con varios intentos a la vez, cada uno cuenta).
    // MySQL aplica las asignaciones en orden: primero el bloqueo (con el valor de antes) y luego el contador.
    await pool.query(
      `UPDATE mi_cuenta_claves SET bloqueado_hasta = IF(intentos_fallidos + 1 >= ?, NOW() + INTERVAL ? MINUTE, bloqueado_hasta),
              intentos_fallidos = IF(intentos_fallidos + 1 >= ?, 0, intentos_fallidos + 1) WHERE id = ?`,
      [MAX_INTENTOS, BLOQUEO_MINUTOS, MAX_INTENTOS, clave.id]);
    const [[{ bloquear }]] = await pool.query('SELECT bloqueado_hasta > NOW() AS bloquear FROM mi_cuenta_claves WHERE id = ?', [clave.id]);
    throw new AppError(bloquear ? `Demasiados intentos. Espera ${BLOQUEO_MINUTOS} min o crea una contraseña nueva.` : INCORRECTO, bloquear ? 429 : 401);
  }
  await pool.query('UPDATE mi_cuenta_claves SET intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id = ?', [clave.id]);
  const recuperada = await require('./perfilClientaService').recuperarSiPidio(c.documento);
  if (recuperada) c = await cuentasDe(c.documento);
  return { documento: c.documento, ids: c.ids, recuperada };
}

// Sesión liviana para la barra de la web: nombre de quien ingresó (sin datos de la cuenta)
async function sesion(ids) {
  const lista = await cuentas(ids);
  return { id: lista[0] ? lista[0].id : null, nombre: lista[0] ? lista[0].nombre : '', cuentas: lista };
}

// Nombres de las cuentas para el selector (propia y menores a cargo)
async function cuentas(ids) {
  if (!ids || !ids.length) return [];
  const [filas] = await pool.query(
    "SELECT id, nombre, apoderado_documento IS NOT NULL AND TIMESTAMPDIFF(YEAR, fecha_nacimiento, CURDATE()) < 18 AS menor FROM clientes WHERE id IN (?) AND estado = 'Activo'", [ids]);
  return ids.map(id => filas.find(f => f.id === id)).filter(Boolean).map(f => ({ id: f.id, nombre: f.nombre, menor: !!f.menor }));
}

const DIAS = { 1: 'Lunes', 2: 'Martes', 3: 'Miércoles', 4: 'Jueves', 5: 'Viernes', 6: 'Sábado', 7: 'Domingo' };

async function resumen(clienteId) {
  const [[c]] = await pool.query(
    `SELECT id, nombre, documento, correo, telefono, consentimiento_biometrico, apoderado_nombre, apoderado_parentesco, apoderado_correo, aviso_ingreso_apoderado,
            TIMESTAMPDIFF(YEAR, fecha_nacimiento, CURDATE()) AS edad
     FROM clientes WHERE id = ? AND estado = 'Activo'`, [clienteId]);
  if (!c) throw new AppError('Tu cuenta no está disponible. Acércate a recepción.', 404);
  const hoy = fechaLocal();

  // Membresía: la activa con vencimiento más lejano (o la última que tuvo)
  const [[m]] = await pool.query(
    `SELECT cm.id, cm.tipo, DATE_FORMAT(cm.fecha_inicio, '%Y-%m-%d') AS desde, DATE_FORMAT(cm.fecha_vencimiento, '%Y-%m-%d') AS vence, cm.estado,
            COALESCE(cat.beneficios, (SELECT b.beneficios FROM membresias b WHERE b.nombre = cm.tipo AND b.estado <> 'Eliminado' LIMIT 1)) AS beneficios
     FROM clientes_membresias cm LEFT JOIN membresias cat ON cat.id = cm.catalogo_id
     WHERE cm.cliente_id = ? AND cm.estado <> 'Cancelada'
     ORDER BY (cm.estado = 'Activa') DESC, cm.fecha_vencimiento DESC LIMIT 1`, [clienteId]);
  let membresia = null;
  if (m) {
    const [[cong]] = await pool.query(
      `SELECT DATE_FORMAT(desde, '%Y-%m-%d') AS desde, DATE_FORMAT(hasta, '%Y-%m-%d') AS hasta FROM congelamientos
       WHERE membresia_id = ? AND estado = 'Activo' AND hasta >= ? ORDER BY desde LIMIT 1`, [m.id, hoy]);
    const dias = Math.round((new Date(m.vence + 'T00:00:00') - new Date(hoy + 'T00:00:00')) / 86400000);
    const situacion = m.estado !== 'Activa' || dias < 0 ? 'Vencida'
      : cong && cong.desde <= hoy ? 'Congelada' : dias <= 7 ? 'Por vencer' : 'Vigente';
    membresia = { plan: m.tipo, desde: m.desde, vence: m.vence, dias_restantes: Math.max(0, dias), situacion, congelamiento: cong || null, beneficios: listaBeneficios(m.beneficios) };
  }

  // Rutina asignada (con los ejercicios por día si se armó con el armador)
  const [[r]] = await pool.query(
    `SELECT r.nombre, r.dias_semana, r.grupos_musculares, r.ejercicios, a.observaciones, DATE_FORMAT(a.desde, '%Y-%m-%d') AS desde, DATE_FORMAT(a.vence, '%Y-%m-%d') AS vence,
            u.nombre AS asigno, u.genero AS asigno_genero
     FROM cliente_rutinas a JOIN rutinas r ON r.id = a.rutina_id LEFT JOIN usuarios u ON u.id = a.asignado_por
     WHERE a.cliente_id = ? AND a.estado = 'Activa' ORDER BY a.desde DESC LIMIT 1`, [clienteId]);
  let rutina = null;
  if (r) {
    let dias = null;
    try {
      const lista = JSON.parse(r.ejercicios || '');
      if (Array.isArray(lista)) dias = lista.sort((a, b) => a.diaSemana - b.diaSemana).map(d => ({ dia: DIAS[d.diaSemana] || 'Día', musculos: (d.musculos || []).map(x => ({ nombre: x.nombre, ejercicios: x.ejercicios || [] })) }));
    } catch (e) { dias = null; }
    rutina = { entrenador: r.asigno ? { nombre: String(r.asigno).split(/\s+/)[0], genero: r.asigno_genero } : null, nombre: r.nombre, dias_semana: r.dias_semana, enfoque: r.grupos_musculares, indicaciones: r.observaciones, desde: r.desde, vence: r.vence, vencida: !!(r.vence && r.vence < hoy), dias, texto: dias ? null : r.ejercicios };
  }

  const [asistencias] = await pool.query(
    `SELECT DATE_FORMAT(fecha_hora, '%Y-%m-%d %H:%i') AS fecha, DATE_FORMAT(salida_en, '%H:%i') AS salida, estado FROM asistencias
     WHERE cliente_id = ? ORDER BY fecha_hora DESC LIMIT 5`, [clienteId]); // las demás, con filtro, en historialAsistencias
  const [[{ mes }]] = await pool.query(
    "SELECT COUNT(*) AS mes FROM asistencias WHERE cliente_id = ? AND estado = 'Ingreso Exitoso' AND fecha_hora >= DATE_FORMAT(CURDATE(), '%Y-%m-01')", [clienteId]);
  const { pagos } = await historialPagos(clienteId, { pagina: 1 });

  return {
    id: c.id, nombre: c.nombre, documento: c.documento, correo: c.correo, celular: c.telefono, biometria: !!c.consentimiento_biometrico,
    apoderado: c.apoderado_nombre && c.edad !== null && c.edad < 18
      ? { nombre: c.apoderado_nombre, parentesco: c.apoderado_parentesco, correo: c.apoderado_correo, aviso_ingreso: !!c.aviso_ingreso_apoderado } : null,
    membresia, rutina, asistencias_mes: Number(mes), asistencias,
    pagos
  };
}

// Un beneficio por línea -> lista sin los textos de relleno ("Aún no hay beneficios")
function listaBeneficios(texto) {
  return String(texto || '').split(/\r?\n/).map(b => b.trim()).filter(b => b && !/^(a[uú]n no hay|no hay|sin) /i.test(b));
}

// ---------- Historial de asistencias (Mi cuenta y app) ----------
// Filtro por periodo y de a pocas: se ven 5 y "Ver más" trae las siguientes (desde = cuántas ya se muestran)
const PERIODOS = {
  semana: "fecha_hora >= CURDATE() - INTERVAL WEEKDAY(CURDATE()) DAY",                       // desde el lunes
  mes: "fecha_hora >= DATE_FORMAT(CURDATE(), '%Y-%m-01')",
  mes_pasado: "fecha_hora >= DATE_FORMAT(CURDATE() - INTERVAL 1 MONTH, '%Y-%m-01') AND fecha_hora < DATE_FORMAT(CURDATE(), '%Y-%m-01')",
  todo: '1 = 1'
};
async function historialAsistencias(clienteId, { periodo = 'mes', desde = 0, cantidad = 5 } = {}) {
  if (!PERIODOS[periodo]) periodo = 'mes';
  const inicio = Math.max(0, Math.min(100000, parseInt(desde, 10) || 0));
  const cuantas = Math.max(1, Math.min(50, parseInt(cantidad, 10) || 5));
  const filtro = PERIODOS[periodo]; // texto fijo de la lista de arriba, nunca lo que manda la clienta
  const [filas] = await pool.query(
    `SELECT DATE_FORMAT(fecha_hora, '%Y-%m-%d %H:%i') AS fecha, DATE_FORMAT(salida_en, '%H:%i') AS salida, estado FROM asistencias
     WHERE cliente_id = ? AND ${filtro} ORDER BY fecha_hora DESC, id DESC LIMIT ? OFFSET ?`, [clienteId, cuantas, inicio]);
  const [[t]] = await pool.query(
    `SELECT COUNT(*) AS total, COALESCE(SUM(estado = 'Ingreso Exitoso'), 0) AS ingresos FROM asistencias WHERE cliente_id = ? AND ${filtro}`, [clienteId]);
  const total = Number(t.total);
  return { periodo, total, ingresos: Number(t.ingresos), asistencias: filas, hay_mas: inicio + filas.length < total };
}

// ---------- Historial de pagos y váucher de cada uno ----------
const POR_PAGINA = 10;
const CON_VOUCHER = ['Pagado', 'Cancelado']; // un pago pendiente (en línea sin confirmar) aún no tiene váucher

// La app los filtra por periodo y de a pocos, como las asistencias (periodo + desde + cantidad); la web, por páginas de 10
const PERIODOS_PAGOS = {
  mes: "fecha_pago >= DATE_FORMAT(CURDATE(), '%Y-%m-01')",
  mes_pasado: "fecha_pago >= DATE_FORMAT(CURDATE() - INTERVAL 1 MONTH, '%Y-%m-01') AND fecha_pago < DATE_FORMAT(CURDATE(), '%Y-%m-01')",
  anio: "fecha_pago >= DATE_FORMAT(CURDATE(), '%Y-01-01')",
  todo: '1 = 1'
};
async function historialPagos(clienteId, { pagina = 1, periodo, desde, cantidad } = {}) {
  const pag = Math.max(1, Math.min(1000, parseInt(pagina, 10) || 1));
  const porPeriodo = periodo !== undefined;
  const filtro = porPeriodo ? (PERIODOS_PAGOS[periodo] || PERIODOS_PAGOS.todo) : '1 = 1'; // texto fijo, nunca lo que manda la clienta
  const limite = porPeriodo ? Math.max(1, Math.min(50, parseInt(cantidad, 10) || 5)) : POR_PAGINA;
  const inicio = porPeriodo ? Math.max(0, Math.min(100000, parseInt(desde, 10) || 0)) : (pag - 1) * POR_PAGINA;
  const [filas] = await pool.query(
    `SELECT id, DATE_FORMAT(fecha_pago, '%Y-%m-%d') AS fecha, DATE_FORMAT(fecha_pago, '%H:%i') AS hora, concepto, monto,
            COALESCE((SELECT GROUP_CONCAT(CONCAT(pp.metodo_pago, ' S/ ', FORMAT(pp.monto, 2)) ORDER BY pp.id SEPARATOR ' + ') FROM pagos_partes pp WHERE pp.pago_id = pagos.id), metodo_pago) AS metodo_pago, canal, estado, comprobante
     FROM pagos WHERE cliente_id = ? AND ${filtro} ORDER BY fecha_pago DESC, id DESC LIMIT ? OFFSET ?`, [clienteId, limite, inicio]);
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM pagos WHERE cliente_id = ? AND ${filtro}`, [clienteId]);
  if (porPeriodo) {
    const yapeP = await require('./comprobantesYapeService').estadoDePagos(clienteId, filas.filter(p => p.estado === 'Pendiente').map(p => p.id));
    return {
      periodo: PERIODOS_PAGOS[periodo] ? periodo : 'todo', total: Number(total), hay_mas: inicio + filas.length < Number(total),
      pagos: filas.map(p => ({ ...p, monto: Number(p.monto), voucher: CON_VOUCHER.includes(p.estado), ...(yapeP.get(p.id) ? { yape: yapeP.get(p.id) } : {}) }))
    };
  }
  // Pagos pendientes que se pueden pagar con Yape desde la app: si puede subir el comprobante y cómo va el último
  const yape = await require('./comprobantesYapeService').estadoDePagos(clienteId, filas.filter(p => p.estado === 'Pendiente').map(p => p.id));
  return {
    pagina: pag, por_pagina: POR_PAGINA, total: Number(total), paginas: Math.max(1, Math.ceil(Number(total) / POR_PAGINA)),
    pagos: filas.map(p => ({ ...p, monto: Number(p.monto), voucher: CON_VOUCHER.includes(p.estado), ...(yape.get(p.id) ? { yape: yape.get(p.id) } : {}) }))
  };
}

const fechaPe = (f) => (f ? String(f).split('-').reverse().join('/') : '');

// Todo lo que lleva el PDF del váucher. Solo pagos de ESA cuenta (la de la sesión)
async function datosVoucher(clienteId, pagoId) {
  const [[p]] = await pool.query(
    `SELECT p.id, p.concepto, p.monto, COALESCE((SELECT GROUP_CONCAT(CONCAT(pp.metodo_pago, ' S/ ', FORMAT(pp.monto, 2)) ORDER BY pp.id SEPARATOR ' + ') FROM pagos_partes pp WHERE pp.pago_id = p.id), p.metodo_pago) AS metodo_pago, p.canal, p.estado, p.comprobante,
            DATE_FORMAT(p.fecha_pago, '%d/%m/%Y %H:%i') AS fecha, DATE_FORMAT(p.anulado_en, '%d/%m/%Y') AS anulado_en,
            c.nombre AS cliente, c.documento, cm.tipo, DATE_FORMAT(cm.fecha_inicio, '%Y-%m-%d') AS inicio, DATE_FORMAT(cm.fecha_vencimiento, '%Y-%m-%d') AS vence,
            (SELECT referencia FROM transacciones_pasarela t WHERE t.pago_id = p.id ORDER BY t.id DESC LIMIT 1) AS referencia,
            (SELECT CONCAT(ce.serie, '-', LPAD(ce.numero, 8, '0')) FROM comprobantes_electronicos ce
              WHERE ce.pago_id = p.id AND ce.tipo = 'Boleta' AND ce.modo = 'produccion' AND ce.estado = 'Aceptado' LIMIT 1) AS boleta
     FROM pagos p JOIN clientes c ON c.id = p.cliente_id LEFT JOIN clientes_membresias cm ON cm.id = p.membresia_id
     WHERE p.id = ? AND p.cliente_id = ?`, [pagoId, clienteId]);
  if (!p) throw new AppError('No encontramos ese pago en tu cuenta.', 404);
  if (!CON_VOUCHER.includes(p.estado)) throw new AppError('Este pago aún no se confirma: el váucher estará listo cuando se apruebe.', 409);
  const [productos] = await pool.query(
    `SELECT d.cantidad, pr.nombre, d.subtotal FROM ventas v JOIN ventas_detalle d ON d.venta_id = v.id JOIN productos pr ON pr.id = d.producto_id
     WHERE v.pago_id = ? ORDER BY d.id`, [p.id]);
  const [[venta]] = await pool.query('SELECT costo_envio, descuento_combo, combos_texto FROM ventas WHERE pago_id = ? LIMIT 1', [p.id]);
  return {
    envio: venta ? Number(venta.costo_envio) : 0, descuento_combo: venta ? Number(venta.descuento_combo) : 0, combos: venta ? venta.combos_texto : null,
    ...p, monto: Number(p.monto), comprobante: p.comprobante || 'GF-' + String(p.id).padStart(6, '0'),
    membresia: p.tipo ? { tipo: p.tipo, inicio: fechaPe(p.inicio), vence: fechaPe(p.vence) } : null,
    productos: productos.map(d => ({ cantidad: d.cantidad, nombre: d.nombre, subtotal: Number(d.subtotal) }))
  };
}

// Enlace firmado de 10 minutos para descargar un váucher sin cookie (la app lo abre en el navegador del celular)
const crypto = require('crypto');
const VIGENCIA_ENLACE_MS = 10 * 60 * 1000;
const firmar = (texto) => crypto.createHmac('sha256', process.env.SESSION_SECRET || '').update('voucher:' + texto).digest('base64url');
function enlaceVoucher(clienteId, pagoId) {
  const datos = `${Number(pagoId)}.${Number(clienteId)}.${Date.now() + VIGENCIA_ENLACE_MS}`;
  return `/api/publico/mi-cuenta/pagos/${Number(pagoId)}/voucher?t=${Buffer.from(datos).toString('base64url')}.${firmar(datos)}`;
}
// -> clienteId si el enlace es válido para ese pago; null si no
function leerEnlaceVoucher(token, pagoId) {
  const [b64, firma] = String(token || '').split('.');
  if (!b64 || !firma) return null;
  const datos = Buffer.from(b64, 'base64url').toString();
  const esperada = firmar(datos);
  if (firma.length !== esperada.length || !crypto.timingSafeEqual(Buffer.from(firma), Buffer.from(esperada))) return null;
  const [pago, cliente, vence] = datos.split('.').map(Number);
  return pago === Number(pagoId) && vence > Date.now() ? cliente : null;
}

// Al dar de baja o reactivar a una clienta: toda sesión de Mi cuenta abierta antes deja de valer (web y app) y se
// olvidan los celulares con "Mantener mi sesión". Al reactivarla tiene que volver a ingresar con DNI y contraseña.
async function cerrarSesiones(clienteId, conn = pool) {
  await conn.query('UPDATE clientes SET sesion_desde = NOW(3) WHERE id = ?', [clienteId]);
  await conn.query('DELETE d FROM mi_cuenta_dispositivos d JOIN clientes c ON c.documento = d.documento WHERE c.id = ?', [clienteId]);
  // Su contraseña de Mi cuenta también: al volver crea una nueva con el código a su correo (si volvió con otro correo,
  // la contraseña anterior no debe servir)
  await conn.query('DELETE k FROM mi_cuenta_claves k JOIN clientes c ON c.documento = k.documento WHERE c.id = ?', [clienteId]);
}

// ¿Siguen valiendo las cuentas de esta sesión? (todas activas y sin baja/reactivación después de ingresar)
async function sesionVigente(ids, desdeMs) {
  if (!ids || !ids.length) return false;
  const [[{ n }]] = await pool.query(
    "SELECT COUNT(*) AS n FROM clientes WHERE id IN (?) AND estado = 'Activo' AND (sesion_desde IS NULL OR sesion_desde < FROM_UNIXTIME(? / 1000))",
    [ids, Number(desdeMs) || 0]);
  return Number(n) === ids.length;
}

// La socia cambia su correo y su celular desde Mi cuenta (web o app). El nombre y el DNI no: se corrigen en recepción.
// El correo nuevo se confirma con el código que le llega (con él entra y recupera su contraseña) y no puede ser el
// de otra clienta. La cuenta de una menor usa los datos de su apoderado: esos se cambian en recepción.
async function actualizarContacto(clienteId, { correo, telefono, verificacion } = {}) {
  const validar = require('../utils/validar');
  const [[c]] = await pool.query(
    `SELECT id, correo, telefono, apoderado_nombre, TIMESTAMPDIFF(YEAR, fecha_nacimiento, CURDATE()) AS edad
       FROM clientes WHERE id = ? AND estado = 'Activo'`, [clienteId]);
  if (!c) throw new AppError('Tu cuenta no está disponible. Acércate a recepción.', 404);
  if (c.apoderado_nombre && c.edad !== null && c.edad < 18) throw new AppError('Los datos de contacto de una menor son los de su apoderado: para cambiarlos, acércate a recepción.', 403);
  const tel = validar.celular(telefono, { campo: 'El celular', obligatorio: true });
  const nuevo = validar.correo(correo, { campo: 'El correo', obligatorio: true });
  const cambiaCorreo = String(c.correo || '').toLowerCase() !== nuevo;
  if (!cambiaCorreo && tel === c.telefono) return { correo: c.correo, celular: c.telefono, cambios: [] };
  if (cambiaCorreo) {
    const [[otra]] = await pool.query("SELECT id FROM clientes WHERE LOWER(correo) = ? AND id <> ? AND estado <> 'Eliminado' LIMIT 1", [nuevo, c.id]);
    if (otra) throw new AppError('Ese correo ya lo usa otra cuenta del gimnasio. Escribe otro o acércate a recepción.', 409);
    await require('./verificacionCorreoService').exigirToken(nuevo, verificacion);
  }
  await pool.query(`UPDATE clientes SET correo = ?, telefono = ?${cambiaCorreo ? ', correo_verificado = 1' : ''} WHERE id = ?`, [nuevo, tel, c.id]);
  require('../sockets/web').avisarWeb(['cuentas', 'clientes']);
  const cambios = [cambiaCorreo ? 'correo' : null, tel !== c.telefono ? 'celular' : null].filter(Boolean);
  return { correo: nuevo, celular: tel, cambios, antes: { correo: c.correo, celular: c.telefono } };
}

module.exports = { actualizarContacto, cerrarSesiones, sesionVigente, solicitarCodigo, crearClave, ingresar, resumen, sesion, cuentas, enmascarar, cuentasDe, historialPagos, historialAsistencias, datosVoucher, enlaceVoucher, leerEnlaceVoucher, MAX_INTENTOS };
