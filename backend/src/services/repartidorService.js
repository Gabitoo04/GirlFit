// =============================================
// GIRL FIT - Repartidores del delivery y su portal
// =============================================
// 1) Postulación: la persona llena "Trabaja con nosotros" en la web (nombres como en su DNI, vehículo, placa,
//    licencia, SOAT, distritos y foto). Recepción la acepta o la rechaza en el módulo Delivery.
// 2) Al aceptarla se crea el repartidor con un PIN temporal al azar que recepción le entrega en persona: entra a su
//    portal (/repartidor) con su celular y ese PIN, y lo cambia la primera vez. Antes era 1234 para todos: quien
//    conociera el celular de un repartidor recién aceptado podía entrar antes que él y quedarse con su cuenta.
//    5 PIN errados seguidos lo bloquean 15 minutos. Recepción puede reiniciarlo (otro PIN temporal al azar).
// 3) Pedidos: recepción asigna el repartidor y marca "listo" (pago aprobado o contraentrega). En su portal el
//    repartidor ve "En espera" (asignado, aún no listo) y "Listo"; marca "Lo recogí" (En camino) y "Entregado"
//    (con una foto de la entrega; si es contraentrega, anota cómo le pagaron: el efectivo lo rinde en recepción).
// Eliminar = borrado lógico. La foto y la ubicación se borran con el repartidor (datos personales).
const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const validar = require('../utils/validar');

const PIN_INICIAL = '1234'; // ya no se entrega: solo se prohíbe como PIN elegido
// PIN de 6 números (1 millón de combinaciones; con 4 eran 10 000 y, aun con el bloqueo, un ataque lento entraba en
// semanas). Los PIN de 4 que ya existían siguen sirviendo para entrar, pero al hacerlo se pide crear uno de 6.
const LARGO_PIN = 6;
const PIN_VALIDO = /^\d{6}$/;
const PIN_ANTIGUO = /^\d{4}$/;
// Fáciles de adivinar: 1234, todos iguales, seguidos (123456, 654321) o repetidos (123123, 121212)
const pinFacil = (p) => p === PIN_INICIAL || /^(\d)\1+$/.test(p) || '0123456789'.includes(p) || '9876543210'.includes(p)
  || /^(\d{3})\1$/.test(p) || /^(\d{2})\1+$/.test(p);
function pinTemporal() {
  let p;
  do { p = String(require('crypto').randomInt(0, 10 ** LARGO_PIN)).padStart(LARGO_PIN, '0'); } while (pinFacil(p));
  return p;
}
const MAX_INTENTOS = 5;
const BLOQUEO_MIN = 15;
const VEHICULOS = ['Moto', 'Bicicleta', 'Auto', 'A pie'];
const CON_MOTOR = ['Moto', 'Auto'];
const avisar = () => require('../sockets/web').avisarWeb(['delivery', 'pedidos', 'cuentas']);

// ---------- Validación de los datos (postulación y edición) ----------
async function fotoLista(foto) {
  if (!foto) return null;
  const m = /^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(foto));
  if (!m) throw new AppError('La foto debe ser una imagen JPG, PNG o WEBP.');
  const bytes = Buffer.from(m[2], 'base64');
  if (bytes.length > 6 * 1024 * 1024) throw new AppError('La foto es muy pesada (máximo 6 MB).');
  try {
    // limitInputPixels: una imagen liviana pero de millones de píxeles ("bomba") no puede llenar la memoria del servidor
    return await require('sharp')(bytes, { limitInputPixels: 40_000_000 }).rotate().resize(480, 480, { fit: 'cover' }).jpeg({ quality: 82 }).toBuffer();
  } catch (e) { throw new AppError('No pudimos leer la foto. Prueba con otra imagen.'); }
}

function datos(d = {}, { conNombre = true } = {}) {
  const r = {};
  if (conNombre) {
    const n = validar.nombresApellidos({ nombres: d.nombres, apellidos: d.apellidos });
    r.nombres = n.nombres; r.apellidos = n.apellidos;
    r.dni = validar.dni(d.dni);
  }
  r.celular = validar.celular(d.celular, { obligatorio: true });
  if (!VEHICULOS.includes(d.vehiculo)) throw new AppError('Elige en qué reparte: moto, bicicleta, auto o a pie.');
  r.vehiculo = d.vehiculo;
  const placa = String(d.placa || '').toUpperCase().replace(/\s/g, '');
  const licencia = String(d.licencia || '').toUpperCase().replace(/\s/g, '');
  r.soat_vigente = [true, 'true', 1, '1'].includes(d.soat_vigente) ? 1 : 0;
  if (CON_MOTOR.includes(r.vehiculo)) {
    // Placas del Perú: moto 1234-AB, auto ABC-123 (con o sin guion)
    if (!/^[A-Z0-9]{2,4}-?[A-Z0-9]{2,4}$/.test(placa) || placa.replace('-', '').length < 5 || placa.replace('-', '').length > 7) {
      throw new AppError('Escribe la placa del vehículo (por ejemplo, 1234-AB o ABC-123).');
    }
    if (!/^[A-Z][0-9]{8}$|^[A-Z0-9]{6,12}$/.test(licencia)) throw new AppError('Escribe el número de tu licencia de conducir.');
    if (!r.soat_vigente) throw new AppError('Para repartir en moto o auto necesitas el SOAT vigente.');
    r.placa = placa; r.licencia = licencia;
  } else { r.placa = null; r.licencia = null; }
  const lista = (Array.isArray(d.distritos) ? d.distritos : String(d.distritos || '').split(','))
    .map(x => String(x).trim()).filter(Boolean);
  if (!lista.length) throw new AppError('Elige al menos un distrito donde puedes repartir.');
  if (lista.length > 15) throw new AppError('Elige como máximo 15 distritos.');
  // Solo los distritos a los que llega el delivery (Delivery -> Configuración), con el nombre de esa lista
  const delivery = require('./deliveryService');
  const zona = delivery.config();
  const fuera = lista.filter(x => !delivery.distritoDeLaZona(x, zona));
  if (fuera.length) throw new AppError(`El delivery llega solo a ${zona.distritos.join(', ')}. Quita: ${fuera.join(', ')}.`);
  r.distritos = [...new Set(lista.map(x => delivery.distritoDeLaZona(x, zona)))].join(', ');
  return r;
}

// ---------- Postulación (página web, sin sesión) ----------
async function postular(d = {}) {
  const r = datos(d);
  const foto = await fotoLista(d.foto);
  if (!foto) throw new AppError('Sube una foto tuya: la clienta la ve para saber quién llega.');
  // Debe aceptar las condiciones vigentes (Delivery -> Configuración); se guarda el texto exacto que aceptó
  if (d.acepta_condiciones !== true) throw new AppError('Lee y acepta las condiciones para repartidores.');
  const condiciones = require('./deliveryService').config().condiciones_repartidor;
  await require('./webService').coincideConDni({ documento: r.dni, nombres: r.nombres, apellidos: r.apellidos });
  const [[ya]] = await pool.query("SELECT estado FROM repartidores WHERE (dni = ? OR celular = ?) AND estado <> 'Eliminado' LIMIT 1", [r.dni, r.celular]);
  if (ya) throw new AppError('Ya eres repartidor de GIRL FIT: entra a tu portal con tu celular y tu PIN.', 409);
  const [[pendiente]] = await pool.query("SELECT id FROM postulaciones_repartidor WHERE dni = ? AND estado = 'Pendiente' LIMIT 1", [r.dni]);
  if (pendiente) throw new AppError('Ya recibimos tu postulación: te llamaremos a tu celular.', 409);
  const [ins] = await pool.query(
    `INSERT INTO postulaciones_repartidor (nombres, apellidos, dni, celular, vehiculo, placa, licencia, soat_vigente, distritos, foto, condiciones_aceptadas, condiciones_aceptadas_en)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
    [r.nombres, r.apellidos, r.dni, r.celular, r.vehiculo, r.placa, r.licencia, r.soat_vigente, r.distritos, foto, condiciones]);
  avisar();
  return { id: ins.insertId, mensaje: '¡Gracias! Recibimos tu postulación. Te llamaremos a tu celular.' };
}

// ---------- Panel: postulaciones ----------
const COLUMNAS = 'id, nombres, apellidos, dni, celular, vehiculo, placa, licencia, soat_vigente, distritos, foto IS NOT NULL AS tiene_foto';

async function postulaciones({ estado = 'Pendiente' } = {}) {
  const estados = ['Pendiente', 'Aceptada', 'Rechazada'];
  const [filas] = await pool.query(
    `SELECT ${COLUMNAS}, estado, motivo, DATE_FORMAT(creado_en, '%Y-%m-%d %H:%i') AS creado_en,
            condiciones_aceptadas, DATE_FORMAT(condiciones_aceptadas_en, '%Y-%m-%d %H:%i') AS condiciones_aceptadas_en
       FROM postulaciones_repartidor WHERE estado = ? ORDER BY creado_en DESC LIMIT 200`, [estados.includes(estado) ? estado : 'Pendiente']);
  return filas.map(f => ({ ...f, soat_vigente: !!f.soat_vigente, tiene_foto: !!f.tiene_foto }));
}

async function postulacion(id) {
  const [[p]] = await pool.query("SELECT * FROM postulaciones_repartidor WHERE id = ? AND estado <> 'Eliminada'", [Number(id) || 0]);
  if (!p) throw new AppError('No encontramos esa postulación.', 404);
  return p;
}

async function aceptar(id, usuarioId) {
  const p = await postulacion(id);
  if (p.estado !== 'Pendiente') throw new AppError(`Esa postulación ya está ${p.estado.toLowerCase()}.`, 409);
  const [[ya]] = await pool.query("SELECT id FROM repartidores WHERE (dni = ? OR celular = ?) AND estado <> 'Eliminado' LIMIT 1", [p.dni, p.celular]);
  if (ya) throw new AppError('Ya hay un repartidor con ese DNI o celular.', 409);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    // Un repartidor eliminado que vuelve a postular: se reutiliza su registro (DNI y celular son únicos)
    const [[antiguo]] = await conn.query("SELECT id FROM repartidores WHERE (dni = ? OR celular = ?) AND estado = 'Eliminado' LIMIT 1", [p.dni, p.celular]);
    const temporal = pinTemporal();
    const pin = await bcrypt.hash(temporal, 10);
    const valores = [p.nombres, p.apellidos, p.dni, p.celular, p.vehiculo, p.placa, p.licencia, p.soat_vigente, p.distritos, p.foto, pin, p.id, usuarioId];
    let repartidorId;
    if (antiguo) {
      await conn.query(
        `UPDATE repartidores SET nombres = ?, apellidos = ?, dni = ?, celular = ?, vehiculo = ?, placa = ?, licencia = ?, soat_vigente = ?, distritos = ?,
           foto = ?, foto_version = foto_version + 1, pin_hash = ?, pin_cambiado = 0, pin_cambiado_en = NULL, intentos_fallidos = 0, bloqueado_hasta = NULL,
           postulacion_id = ?, creado_por = ?, estado = 'Activo', creado_en = NOW() WHERE id = ?`, [...valores, antiguo.id]);
      repartidorId = antiguo.id;
    } else {
      const [ins] = await conn.query(
        `INSERT INTO repartidores (nombres, apellidos, dni, celular, vehiculo, placa, licencia, soat_vigente, distritos, foto, pin_hash, postulacion_id, creado_por)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, valores);
      repartidorId = ins.insertId;
    }
    await conn.query("UPDATE postulaciones_repartidor SET estado = 'Aceptada', revisado_por = ?, revisado_en = NOW() WHERE id = ?", [usuarioId, p.id]);
    await conn.commit();
    avisar();
    return { id: repartidorId, nombre: `${p.nombres} ${p.apellidos}`, celular: p.celular, pin: temporal };
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
}

// ---------- Panel: agregar un repartidor directamente (sin que postule por la web) ----------
// Mismas validaciones que la postulación. La foto es opcional aquí (se puede subir después). Queda con un PIN temporal
// que se le entrega en persona; al entrar a su portal lo cambia.
async function crear(d = {}, usuarioId) {
  const r = datos(d);
  const foto = await fotoLista(d.foto);
  await require('./webService').coincideConDni({ documento: r.dni, nombres: r.nombres, apellidos: r.apellidos });
  const [[ya]] = await pool.query("SELECT id FROM repartidores WHERE (dni = ? OR celular = ?) AND estado <> 'Eliminado' LIMIT 1", [r.dni, r.celular]);
  if (ya) throw new AppError('Ya hay un repartidor con ese DNI o celular.', 409);
  const temporal = pinTemporal();
  const pin = await bcrypt.hash(temporal, 10);
  const [[antiguo]] = await pool.query("SELECT id FROM repartidores WHERE (dni = ? OR celular = ?) AND estado = 'Eliminado' LIMIT 1", [r.dni, r.celular]);
  const valores = [r.nombres, r.apellidos, r.dni, r.celular, r.vehiculo, r.placa, r.licencia, r.soat_vigente, r.distritos, foto, pin, usuarioId];
  let id;
  if (antiguo) {
    await pool.query(
      `UPDATE repartidores SET nombres = ?, apellidos = ?, dni = ?, celular = ?, vehiculo = ?, placa = ?, licencia = ?, soat_vigente = ?, distritos = ?,
         foto = ?, foto_version = foto_version + 1, pin_hash = ?, pin_cambiado = 0, pin_cambiado_en = NULL, intentos_fallidos = 0, bloqueado_hasta = NULL,
         postulacion_id = NULL, creado_por = ?, estado = 'Activo', creado_en = NOW() WHERE id = ?`, [...valores, antiguo.id]);
    id = antiguo.id;
  } else {
    const [ins] = await pool.query(
      `INSERT INTO repartidores (nombres, apellidos, dni, celular, vehiculo, placa, licencia, soat_vigente, distritos, foto, pin_hash, creado_por)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, valores);
    id = ins.insertId;
  }
  avisar();
  return { id, nombre: `${r.nombres} ${r.apellidos}`, celular: r.celular, pin: temporal };
}

async function rechazar(id, motivo, usuarioId) {
  const p = await postulacion(id);
  if (p.estado !== 'Pendiente') throw new AppError(`Esa postulación ya está ${p.estado.toLowerCase()}.`, 409);
  const m = validar.textoLibre(motivo, { campo: 'El motivo', max: 200, real: true });
  await pool.query("UPDATE postulaciones_repartidor SET estado = 'Rechazada', motivo = ?, revisado_por = ?, revisado_en = NOW() WHERE id = ?", [m, usuarioId, p.id]);
  avisar();
  return { id: p.id, nombre: `${p.nombres} ${p.apellidos}` };
}

async function fotoPostulacion(id) {
  const [[p]] = await pool.query("SELECT foto FROM postulaciones_repartidor WHERE id = ? AND estado <> 'Eliminada'", [Number(id) || 0]);
  return p && p.foto ? p.foto : null;
}

// ---------- Panel: repartidores ----------
async function listar() {
  const [filas] = await pool.query(
    `SELECT ${COLUMNAS}, foto_version, estado, pin_cambiado, bloqueado_hasta > NOW() AS bloqueado,
            (SELECT COUNT(*) FROM ventas v WHERE v.repartidor_id = r.id AND v.entrega IN ('Por enviar', 'En camino')) AS pendientes,
            (SELECT COUNT(*) FROM ventas v WHERE v.repartidor_id = r.id AND v.entrega = 'Entregado') AS entregados
       FROM repartidores r WHERE estado <> 'Eliminado' ORDER BY estado, nombres`);
  return filas.map(f => ({ ...f, nombre: `${f.nombres} ${f.apellidos}`, soat_vigente: !!f.soat_vigente, tiene_foto: !!f.tiene_foto,
    pin_cambiado: !!f.pin_cambiado, bloqueado: !!f.bloqueado, pendientes: Number(f.pendientes), entregados: Number(f.entregados) }));
}

async function repartidor(id, { activo = false } = {}) {
  const [[r]] = await pool.query(`SELECT * FROM repartidores WHERE id = ? AND estado ${activo ? "= 'Activo'" : "<> 'Eliminado'"}`, [Number(id) || 0]);
  if (!r) throw new AppError(activo ? 'Ese repartidor no está activo.' : 'No encontramos a ese repartidor.', 404);
  return r;
}

// Recepción corrige sus datos (el DNI y el nombre no cambian: son los de su postulación) o lo activa/desactiva
async function actualizar(id, d = {}) {
  const r = await repartidor(id);
  const nuevos = datos({ ...r, ...d }, { conNombre: false });
  const estado = d.estado === undefined ? r.estado : d.estado;
  if (!['Activo', 'Inactivo'].includes(estado)) throw new AppError('Estado inválido.');
  const [[otro]] = await pool.query("SELECT id FROM repartidores WHERE celular = ? AND id <> ? AND estado <> 'Eliminado'", [nuevos.celular, r.id]);
  if (otro) throw new AppError('Ese celular ya es de otro repartidor.', 409);
  if (estado === 'Inactivo') await exigirSinPedidos(r.id, 'desactivarlo');
  await pool.query(
    'UPDATE repartidores SET celular = ?, vehiculo = ?, placa = ?, licencia = ?, soat_vigente = ?, distritos = ?, estado = ? WHERE id = ?',
    [nuevos.celular, nuevos.vehiculo, nuevos.placa, nuevos.licencia, nuevos.soat_vigente, nuevos.distritos, estado, r.id]);
  avisar();
  return { id: r.id, nombre: `${r.nombres} ${r.apellidos}`, estado };
}

async function exigirSinPedidos(id, accion) {
  const [[{ n }]] = await pool.query("SELECT COUNT(*) AS n FROM ventas WHERE repartidor_id = ? AND entrega IN ('Por enviar', 'En camino')", [id]);
  if (n) throw new AppError(`Tiene ${n} pedido(s) asignado(s) sin entregar: reasígnalos antes de ${accion}.`, 409);
}

async function reiniciarPin(id) {
  const r = await repartidor(id);
  const temporal = pinTemporal();
  await pool.query('UPDATE repartidores SET pin_hash = ?, pin_cambiado = 0, pin_cambiado_en = NOW(), intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id = ?',
    [await bcrypt.hash(temporal, 10), r.id]);
  return { id: r.id, nombre: `${r.nombres} ${r.apellidos}`, pin: temporal };
}

async function eliminar(id) {
  const r = await repartidor(id);
  await exigirSinPedidos(r.id, 'eliminarlo');
  await pool.query("UPDATE repartidores SET estado = 'Eliminado', foto = NULL, ubicacion_lat = NULL, ubicacion_lng = NULL, ubicacion_en = NULL WHERE id = ?", [r.id]);
  avisar();
  return { id: r.id, nombre: `${r.nombres} ${r.apellidos}` };
}

async function foto(id) {
  const [[r]] = await pool.query("SELECT foto FROM repartidores WHERE id = ? AND estado <> 'Eliminado'", [Number(id) || 0]);
  return r && r.foto ? r.foto : null;
}

// ---------- Portal: ingreso con celular y PIN ----------
// Sello de la sesión: si recepción reinicia el PIN o lo desactiva, la sesión abierta se cierra sola
const sello = (pinHash) => require('crypto').createHash('sha256').update(String(pinHash)).digest('hex').slice(0, 16);

async function ingresar(celular, pin) {
  const cel = validar.celular(celular, { obligatorio: true });
  if (!PIN_VALIDO.test(String(pin || '')) && !PIN_ANTIGUO.test(String(pin || ''))) throw new AppError('El PIN son 6 números.');
  const [[r]] = await pool.query("SELECT * FROM repartidores WHERE celular = ? AND estado <> 'Eliminado'", [cel]);
  const NO = 'Celular o PIN incorrectos.';
  if (!r) throw new AppError(NO, 401);
  if (r.estado !== 'Activo') throw new AppError('Tu cuenta de repartidor está desactivada. Habla con el gimnasio.', 403);
  if (r.bloqueado_hasta && new Date(r.bloqueado_hasta) > new Date()) throw new AppError(`Demasiados intentos. Vuelve a intentar en ${BLOQUEO_MIN} minutos o pide al gimnasio que reinicie tu PIN.`, 429);
  if (!(await bcrypt.compare(String(pin), r.pin_hash))) {
    // El intento se suma en la misma operación (dos intentos a la vez no se cuentan como uno)
    await pool.query(
      `UPDATE repartidores SET intentos_fallidos = intentos_fallidos + 1,
         bloqueado_hasta = IF(intentos_fallidos >= ?, NOW() + INTERVAL ? MINUTE, bloqueado_hasta),
         intentos_fallidos = IF(bloqueado_hasta > NOW(), 0, intentos_fallidos) WHERE id = ?`, [MAX_INTENTOS, BLOQUEO_MIN, r.id]);
    throw new AppError(NO, 401);
  }
  // Con un PIN antiguo de 4 números entra, pero antes de seguir debe crear uno de 6
  const antiguo = PIN_ANTIGUO.test(String(pin));
  await pool.query(`UPDATE repartidores SET intentos_fallidos = 0, bloqueado_hasta = NULL${antiguo ? ', pin_cambiado = 0' : ''} WHERE id = ?`, [r.id]);
  return { id: r.id, sello: sello(r.pin_hash), debeCambiarPin: !r.pin_cambiado || antiguo };
}

// Para cada petición del portal: el repartidor de la sesión, si sigue activo y con el mismo PIN
async function deSesion(s) {
  if (!s || !s.repartidorId) return null;
  const [[r]] = await pool.query("SELECT * FROM repartidores WHERE id = ? AND estado = 'Activo'", [s.repartidorId]);
  if (!r || sello(r.pin_hash) !== s.repartidorSello) return null;
  return r;
}

async function cambiarPin(r, actual, nuevo) {
  if (!(await bcrypt.compare(String(actual || ''), r.pin_hash))) throw new AppError('Tu PIN actual no es correcto.', 400);
  const p = String(nuevo || '');
  if (!PIN_VALIDO.test(p)) throw new AppError('El PIN nuevo deben ser 6 números.');
  if (pinFacil(p)) {
    throw new AppError('Elige un PIN difícil de adivinar (no 111111, 123456, 123123 ni números seguidos).');
  }
  const hash = await bcrypt.hash(p, 10);
  await pool.query('UPDATE repartidores SET pin_hash = ?, pin_cambiado = 1, pin_cambiado_en = NOW() WHERE id = ?', [hash, r.id]);
  return { sello: sello(hash) };
}

function perfil(r) {
  return { id: r.id, nombre: `${r.nombres} ${r.apellidos}`, nombres: r.nombres, celular: r.celular, vehiculo: r.vehiculo, placa: r.placa,
    debe_cambiar_pin: !r.pin_cambiado, tiene_foto: !!r.foto, foto_version: r.foto_version };
}

// ---------- Pedidos ----------
// Estado que ven el repartidor y recepción: sin asignar / en espera (asignado, no listo) / listo / en camino / entregado
function etapa(v) {
  if (v.entrega === 'Entregado') return 'Entregado';
  if (v.entrega === 'En camino') return 'En camino';
  if (!v.repartidor_id) return 'Sin repartidor';
  return v.listo_en ? 'Listo' : 'En espera';
}

const SELECT_PEDIDO = `
  SELECT v.id, v.cliente_id, c.nombre AS cliente, v.total, v.costo_envio, v.contraentrega, v.paga_con, v.entrega, v.repartidor, v.repartidor_id,
         v.direccion_envio, v.distrito_envio, v.referencia_envio, v.celular_envio, v.destino_lat, v.destino_lng,
         DATE_FORMAT(v.fecha_venta, '%Y-%m-%d %H:%i') AS fecha, DATE_FORMAT(v.listo_en, '%H:%i') AS listo_en,
         DATE_FORMAT(v.enviado_en, '%H:%i') AS enviado_en, DATE_FORMAT(v.entregado_en, '%Y-%m-%d %H:%i') AS entregado_en,
         p.estado AS estado_pago, p.metodo_pago, p.comprobante, EXISTS (SELECT 1 FROM fotos_entrega fe WHERE fe.venta_id = v.id) AS tiene_foto,
         TIMESTAMPDIFF(MINUTE, v.fecha_venta, v.entregado_en) AS min_total, TIMESTAMPDIFF(MINUTE, v.fecha_venta, v.listo_en) AS min_preparar,
         TIMESTAMPDIFF(MINUTE, v.listo_en, v.enviado_en) AS min_recoger, TIMESTAMPDIFF(MINUTE, v.enviado_en, v.entregado_en) AS min_camino,
         (SELECT GROUP_CONCAT(CONCAT(d.cantidad, ' × ', pr.nombre) ORDER BY d.id SEPARATOR ', ') FROM ventas_detalle d JOIN productos pr ON pr.id = d.producto_id WHERE d.venta_id = v.id) AS productos
    FROM ventas v JOIN pagos p ON p.id = v.pago_id JOIN clientes c ON c.id = v.cliente_id`;
const armar = (f) => ({ ...f, total: Number(f.total), costo_envio: Number(f.costo_envio), contraentrega: !!f.contraentrega, tiene_foto: !!f.tiene_foto,
  destino_lat: f.destino_lat === null ? null : Number(f.destino_lat), destino_lng: f.destino_lng === null ? null : Number(f.destino_lng),
  // Lo que cobra al llegar (contraentrega sin pagar)
  por_cobrar: f.contraentrega && f.estado_pago === 'Pendiente' ? Number(f.total) : 0, etapa: etapa(f), ...vuelto(f), demora: demora(f) });
// Cuánto demoró un pedido entregado (minutos): en total desde que la clienta lo pidió hasta que llegó, y por tramos
// (preparar en el gimnasio, esperar a que el repartidor lo recoja y el camino). null si falta algún momento.
function demora(f) {
  const n = (x) => (x === null || x === undefined || Number(x) < 0 ? null : Number(x));
  if (n(f.min_total) === null) return null;
  return { total: n(f.min_total), preparar: n(f.min_preparar), recoger: n(f.min_recoger), camino: n(f.min_camino) };
}
// Vuelto: la clienta dijo con cuánto pagará en efectivo (null = exacto o con Yape/Plin/tarjeta)
function vuelto(f) {
  const con = f.contraentrega && f.paga_con !== null && f.paga_con !== undefined ? Number(f.paga_con) : null;
  return { paga_con: con, vuelto: con === null ? null : Math.round((con - Number(f.total)) * 100) / 100 };
}

// Panel: los pedidos de delivery entregados un día cualquiera (Entregados → elegir fecha)
async function entregadosDelDia(fecha) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(fecha || '')) || Number.isNaN(Date.parse(fecha))) throw new AppError('Elige una fecha válida.', 400);
  const [filas] = await pool.query(`${SELECT_PEDIDO}
    WHERE v.tipo_entrega = 'Delivery' AND p.estado <> 'Cancelado' AND v.entrega = 'Entregado'
      AND v.entregado_en >= ? AND v.entregado_en < (? + INTERVAL 1 DAY)
    ORDER BY v.entregado_en DESC`, [fecha, fecha]);
  return filas.map(armar);
}

// Panel: todos los pedidos de delivery sin entregar y los entregados de los últimos 7 días
async function pedidosPanel() {
  const [filas] = await pool.query(`${SELECT_PEDIDO}
    WHERE v.tipo_entrega = 'Delivery' AND p.estado <> 'Cancelado'
      AND (v.entrega IN ('Por enviar', 'En camino') OR v.entregado_en >= CURDATE() - INTERVAL 7 DAY)
    ORDER BY v.entrega = 'Entregado', v.fecha_venta`);
  return filas.map(armar);
}

// Portal: solo los suyos (sin entregar y los entregados hoy). El celular y la dirección los ve porque los lleva.
async function pedidosDe(repartidorId) {
  const [filas] = await pool.query(`${SELECT_PEDIDO}
    WHERE v.tipo_entrega = 'Delivery' AND p.estado <> 'Cancelado' AND v.repartidor_id = ?
      AND (v.entrega IN ('Por enviar', 'En camino') OR DATE(v.entregado_en) = CURDATE())
    ORDER BY v.entrega = 'Entregado', v.listo_en IS NULL, v.fecha_venta`, [repartidorId]);
  return filas.map(f => { const { cliente_id, ...resto } = armar(f); return resto; });
}

// Portal -> Historial: cuántos pedidos entregó (hoy, esta semana, este mes y en total) y la lista de los entregados
// del periodo, de 10 en 10. Sin celular ni punto exacto de la clienta: ya no los necesita.
const PERIODOS_HISTORIAL = {
  semana: 'v.entregado_en >= CURDATE() - INTERVAL WEEKDAY(CURDATE()) DAY',
  mes: "v.entregado_en >= DATE_FORMAT(CURDATE(), '%Y-%m-01')",
  todo: '1 = 1'
};
const POR_PAGINA_HISTORIAL = 10;
async function historialDe(repartidorId, { periodo = 'semana', pagina = 1 } = {}) {
  const filtro = PERIODOS_HISTORIAL[periodo];
  if (!filtro) throw new AppError('Periodo inválido.');
  const pag = Math.max(1, Math.min(10000, parseInt(pagina, 10) || 1));
  const base = `FROM ventas v JOIN pagos p ON p.id = v.pago_id
    WHERE v.tipo_entrega = 'Delivery' AND v.entrega = 'Entregado' AND p.estado <> 'Cancelado' AND v.repartidor_id = ?`;
  const [[conteo]] = await pool.query(
    `SELECT SUM(DATE(v.entregado_en) = CURDATE()) AS hoy,
            SUM(${PERIODOS_HISTORIAL.semana}) AS semana,
            SUM(${PERIODOS_HISTORIAL.mes}) AS mes,
            COUNT(*) AS total,
            SUM(${filtro}) AS del_periodo,
            COALESCE(SUM(IF(${filtro} AND v.contraentrega, v.total, 0)), 0) AS cobrado
       ${base}`, [repartidorId]);
  const [filas] = await pool.query(
    `SELECT v.id, v.distrito_envio, v.direccion_envio, v.total, v.contraentrega, p.metodo_pago,
            DATE_FORMAT(v.entregado_en, '%Y-%m-%d %H:%i') AS entregado_en,
            (SELECT GROUP_CONCAT(CONCAT(d.cantidad, ' × ', pr.nombre) ORDER BY d.id SEPARATOR ', ') FROM ventas_detalle d JOIN productos pr ON pr.id = d.producto_id WHERE d.venta_id = v.id) AS productos
       ${base} AND ${filtro}
      ORDER BY v.entregado_en DESC, v.id DESC LIMIT ? OFFSET ?`, [repartidorId, POR_PAGINA_HISTORIAL, (pag - 1) * POR_PAGINA_HISTORIAL]);
  const n = (x) => Number(x) || 0;
  const delPeriodo = n(conteo.del_periodo);
  return {
    resumen: { hoy: n(conteo.hoy), semana: n(conteo.semana), mes: n(conteo.mes), total: n(conteo.total), cobrado: n(conteo.cobrado) },
    periodo, pagina: pag, paginas: Math.max(1, Math.ceil(delPeriodo / POR_PAGINA_HISTORIAL)), cantidad: delPeriodo,
    pedidos: filas.map(f => ({ ...f, total: Number(f.total), contraentrega: !!f.contraentrega }))
  };
}

async function pedido(ventaId) {
  const [[v]] = await pool.query(`${SELECT_PEDIDO} WHERE v.id = ?`, [Number(ventaId) || 0]);
  if (!v) throw new AppError('No encontramos ese pedido.', 404);
  if (v.estado_pago === 'Cancelado') throw new AppError('Ese pedido se anuló.', 409);
  return v;
}

async function asignar(ventaId, repartidorId) {
  const v = await pedido(ventaId);
  if (v.entrega !== 'Por enviar') throw new AppError(v.entrega === 'En camino' ? 'Ese pedido ya salió: no se puede cambiar el repartidor.' : 'Ese pedido ya se entregó.', 409);
  let r = null;
  if (repartidorId) r = await repartidor(repartidorId, { activo: true });
  await pool.query('UPDATE ventas SET repartidor_id = ?, repartidor = ? WHERE id = ? AND entrega = ?',
    [r ? r.id : null, r ? `${r.nombres} ${r.apellidos}` : null, v.id, 'Por enviar']);
  avisar();
  return { id: v.id, repartidor: r ? `${r.nombres} ${r.apellidos}` : null };
}

// Listo para recoger: solo si el pago ya está aprobado o es contraentrega (si no, sigue "En espera")
async function marcarListo(ventaId, usuarioId, listo = true) {
  const v = await pedido(ventaId);
  if (v.entrega !== 'Por enviar') throw new AppError('Ese pedido ya salió.', 409);
  if (listo && v.estado_pago !== 'Pagado' && !v.contraentrega) throw new AppError('El pago de este pedido todavía no está aprobado: queda en espera.', 409);
  await pool.query('UPDATE ventas SET listo_en = IF(?, NOW(), NULL), listo_por = ? WHERE id = ?', [listo ? 1 : 0, listo ? usuarioId : null, v.id]);
  avisar();
  return { id: v.id, listo };
}

// El repartidor lo recogió: pasa a "En camino" (desde ahí su ubicación se ve en el mapa de la clienta)
async function recoger(r, ventaId) {
  const v = await pedido(ventaId);
  if (v.repartidor_id !== r.id) throw new AppError('Ese pedido no está asignado a ti.', 403);
  if (v.entrega === 'En camino') return { id: v.id, entrega: 'En camino' };
  if (v.entrega !== 'Por enviar') throw new AppError('Ese pedido ya se entregó.', 409);
  if (!v.listo_en) throw new AppError('Ese pedido todavía no está listo: espera a que el gimnasio lo marque como listo.', 409);
  const [u] = await pool.query(
    `UPDATE ventas v JOIN pagos p ON p.id = v.pago_id SET v.entrega = 'En camino', v.enviado_en = NOW()
      WHERE v.id = ? AND v.entrega = 'Por enviar' AND p.estado <> 'Cancelado'`, [v.id]);
  if (!u.affectedRows) throw new AppError('Ese pedido se canceló: no lo lleves.', 409);
  avisar();
  require('./deliveryService').avisarClienta(v.id, 'En camino'); // notificación en la app de la clienta
  return { id: v.id, entrega: 'En camino' };
}

// Al entregar: primero sube la foto de la entrega (obligatoria) y luego marca "Entregado"
async function fotoEntrega(r, ventaId, buffer) {
  const v = await pedido(ventaId);
  if (v.repartidor_id !== r.id) throw new AppError('Ese pedido no está asignado a ti.', 403);
  if (v.entrega !== 'En camino') throw new AppError(v.entrega === 'Entregado' ? 'Ese pedido ya se entregó.' : 'Primero marca "Lo recogí".', 409);
  return require('./deliveryService').guardarFotoEntrega(v.id, buffer);
}

async function entregar(r, ventaId, { metodo_pago, operacion, partes } = {}) {
  const v = await pedido(ventaId);
  if (v.repartidor_id !== r.id) throw new AppError('Ese pedido no está asignado a ti.', 403);
  const delivery = require('./deliveryService');
  if (v.entrega === 'En camino' && !(await delivery.tieneFotoEntrega(v.id))) throw new AppError('Toma la foto de la entrega antes de marcarlo como entregado.');
  return delivery.entregar(v.id, null, { metodo_pago, operacion, partes });
}

// ---------- Ubicación en vivo ----------
// La manda el celular del repartidor (WebSocket) mientras lleva pedidos. Se guarda la última y se reenvía solo a
// las clientas cuyos pedidos van "En camino" con él (sockets/delivery.js).
async function guardarUbicacion(repartidorId, lat, lng) {
  const la = Number(lat), ln = Number(lng);
  if (!isFinite(la) || !isFinite(ln) || Math.abs(la) > 90 || Math.abs(ln) > 180) return null;
  await pool.query('UPDATE repartidores SET ubicacion_lat = ?, ubicacion_lng = ?, ubicacion_en = NOW() WHERE id = ?', [la.toFixed(6), ln.toFixed(6), repartidorId]);
  const [pedidos] = await pool.query(
    "SELECT v.id FROM ventas v JOIN pagos p ON p.id = v.pago_id WHERE v.repartidor_id = ? AND v.entrega = 'En camino' AND p.estado <> 'Cancelado'", [repartidorId]);
  return { lat: +la.toFixed(6), lng: +ln.toFixed(6), pedidos: pedidos.map(p => p.id) };
}

// Para el mapa de Mi cuenta: dónde va su pedido (solo si va en camino) y quién lo lleva
async function seguimiento(ventaId, clienteIds) {
  const [[v]] = await pool.query(
    `SELECT v.id, v.cliente_id, v.entrega, v.destino_lat, v.destino_lng, r.id AS repartidor_id, r.nombres, r.vehiculo, r.placa, r.foto IS NOT NULL AS tiene_foto,
            r.foto_version, r.ubicacion_lat, r.ubicacion_lng, UNIX_TIMESTAMP(r.ubicacion_en) AS ubicacion_ts
       FROM ventas v JOIN pagos p ON p.id = v.pago_id LEFT JOIN repartidores r ON r.id = v.repartidor_id
      WHERE v.id = ? AND v.tipo_entrega = 'Delivery' AND p.estado <> 'Cancelado'`, [Number(ventaId) || 0]);
  if (!v || !clienteIds.includes(v.cliente_id)) return null;
  const enCamino = v.entrega === 'En camino';
  return {
    id: v.id, entrega: v.entrega,
    destino: v.destino_lat === null ? null : { lat: Number(v.destino_lat), lng: Number(v.destino_lng) },
    repartidor: v.repartidor_id ? { id: v.repartidor_id, nombre: v.nombres, vehiculo: v.vehiculo, placa: v.placa, tiene_foto: !!v.tiene_foto, foto_version: v.foto_version } : null,
    ubicacion: enCamino && v.ubicacion_lat !== null ? { lat: Number(v.ubicacion_lat), lng: Number(v.ubicacion_lng), en: new Date(Number(v.ubicacion_ts) * 1000).toISOString() } : null // con zona: la página calcula hace cuánto
  };
}

// Foto del repartidor para la clienta: solo si lleva un pedido suyo
async function fotoParaClienta(repartidorId, clienteIds) {
  if (!clienteIds.length) return null;
  const [[v]] = await pool.query(
    "SELECT 1 FROM ventas WHERE repartidor_id = ? AND cliente_id IN (?) AND tipo_entrega = 'Delivery' AND entrega IN ('Por enviar', 'En camino') LIMIT 1",
    [Number(repartidorId) || 0, clienteIds]);
  return v ? foto(repartidorId) : null;
}

module.exports = { vuelto,
  PIN_INICIAL, LARGO_PIN, VEHICULOS, postular, postulaciones, aceptar, rechazar, fotoPostulacion, crear,
  listar, actualizar, reiniciarPin, eliminar, foto, ingresar, deSesion, cambiarPin, perfil,
  pedidosPanel, entregadosDelDia, pedidosDe, historialDe, asignar, marcarListo, recoger, fotoEntrega, entregar, guardarUbicacion, seguimiento, fotoParaClienta
};
