// =============================================
// GIRL FIT - Pase de invitada (un día gratis)
// =============================================
// Idea innovadora del 25/11/2026 (con las opciones recomendadas):
//   1. Quien no es socia lo pide en la web: DNI, nombre, celular y correo verificado; elige su día (hoy o los
//      próximos 7). Una sola vez por DNI, correo y celular; las socias (o exsocias) no pueden. Llega a la campana.
//   2. Ese día, recepción la busca por DNI (Comunidad → Pases de invitada) y marca su ingreso (una sola vez).
//   3. Al día siguiente le llega un correo: "Inscríbete en las próximas 48 horas y ahorra S/ X" (monto del panel).
//      El descuento sale solo al inscribirse con ese DNI, en la web o en recepción.
const { marca } = require('../utils/marca');
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const { fechaLocal, sumarDias } = require('../utils/constantes');

const DIAS_ANTICIPACION = 7;
const HORAS_OFERTA = 48;

function config() {
  const c = require('./configWebService').leer();
  return { activo: c.pase_activo !== false, descuento: Number.isFinite(c.pase_descuento) ? c.pase_descuento : 20, horas: HORAS_OFERTA, dias: DIAS_ANTICIPACION };
}
function guardarConfig(d = {}) {
  const validar = require('../utils/validar');
  const descuento = validar.monto(d.descuento, { campo: 'El descuento para inscribirse', min: 0, max: 1000 });
  require('./configWebService').guardarAjustes({ pase_activo: d.activo !== false && d.activo !== 'false', pase_descuento: descuento });
  return config();
}

const fechaLarga = (f) => {
  const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const [a, m, d] = f.split('-').map(Number);
  return `${DIAS[new Date(a, m - 1, d).getDay()]} ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
};

// La web pide el pase
async function pedir(data = {}) {
  const c = config();
  if (!c.activo) throw new AppError('Por ahora no estamos dando pases de invitada. Escríbenos y te ayudamos.');
  const validar = require('../utils/validar');
  const datos = validar.datosClienta(data);
  if (!datos.telefono) throw new AppError('El celular es obligatorio (te escribimos si hay algún cambio).');
  if (!datos.correo) throw new AppError('El correo es obligatorio (ahí te llega tu pase).');
  const hoy = fechaLocal();
  const fecha = String(data.fecha_visita || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || fecha < hoy || fecha > sumarDias(hoy, DIAS_ANTICIPACION)) throw new AppError(`Elige un día entre hoy y los próximos ${DIAS_ANTICIPACION} días.`);
  await require('./verificacionCorreoService').exigirToken(datos.correo, data.verificacion);
  // Recién con el correo verificado se dice si ya es socia (así la web no revela quién es socia)
  const [[socia]] = await pool.query(
    `SELECT c.id FROM clientes c WHERE (c.documento = ? OR c.correo = ? OR c.telefono = ?)
        AND EXISTS (SELECT 1 FROM clientes_membresias m WHERE m.cliente_id = c.id) LIMIT 1`, [datos.documento, datos.correo, datos.telefono]);
  if (socia) throw new AppError('El pase de invitada es para quien todavía no es socia. Si ya entrenaste con nosotras, renueva tu membresía en la web o en la app.');
  const [[ya]] = await pool.query('SELECT documento, correo, telefono FROM pases_invitada WHERE documento = ? OR correo = ? OR telefono = ? LIMIT 1', [datos.documento, datos.correo, datos.telefono]);
  if (ya) throw new AppError('Ya pediste tu pase de invitada antes (es uno por persona). Si quieres volver, inscríbete: te esperamos.');
  try {
    await pool.query('INSERT INTO pases_invitada (documento, nombre, telefono, correo, fecha_visita) VALUES (?, ?, ?, ?, ?)',
      [datos.documento, datos.nombre, datos.telefono, datos.correo, fecha]);
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') throw new AppError('Ya pediste tu pase de invitada antes (es uno por persona).', 409);
    throw e;
  }
  const primer = String(datos.nombres || datos.nombre).split(/\s+/)[0];
  require('./notificacionesService').crear({ tipo: 'inscripcion', titulo: `${primer} pidió un pase de invitada`, detalle: `Para el ${fechaLarga(fecha)} · DNI ${datos.documento}`, opcion: 'comunidad', enlace: '/comunidad', clave: `pase:${datos.documento}` }).catch(() => {});
  require('./emailService').enviarComprobante({
    correo: datos.correo, nombre: datos.nombre, titulo: 'Tu pase de invitada',
    intro: `¡Te esperamos! Tu día gratis en ${marca()} es el ${fechaLarga(fecha)}.`,
    filas: [['Día', fechaLarga(fecha)], ['DNI', datos.documento]],
    nota: 'Acércate a recepción con tu DNI ese día. Trae ropa cómoda, una toalla y agua. El pase vale una sola vez.'
  }).catch(() => {});
  require('../sockets/web').avisarWeb(['comunidad']);
  return { ok: true, fecha, fecha_texto: fechaLarga(fecha), nombre: primer };
}

// Panel: pases de hoy primero, luego los próximos y los pasados (los reservados de días pasados se ven como vencidos)
async function listar({ q = '' } = {}) {
  const texto = String(q || '').trim();
  const filtro = texto ? 'WHERE p.documento LIKE ? OR p.nombre LIKE ?' : '';
  const [filas] = await pool.query(
    `SELECT p.id, p.documento, p.nombre, p.telefono, p.correo, DATE_FORMAT(p.fecha_visita, '%Y-%m-%d') AS fecha_visita, p.estado,
            DATE_FORMAT(p.usado_en, '%Y-%m-%d %H:%i') AS usado_en, u.nombre AS usado_por, DATE_FORMAT(p.oferta_hasta, '%Y-%m-%d %H:%i') AS oferta_hasta,
            p.descuento, p.cliente_id, DATE_FORMAT(p.creado_en, '%Y-%m-%d %H:%i') AS creado_en
       FROM pases_invitada p LEFT JOIN usuarios u ON u.id = p.usado_por ${filtro}
      ORDER BY p.fecha_visita = CURDATE() DESC, p.fecha_visita >= CURDATE() DESC, ABS(DATEDIFF(p.fecha_visita, CURDATE())), p.id DESC LIMIT 300`,
    texto ? [`${texto}%`, `%${texto}%`] : []);
  const hoy = fechaLocal();
  const lista = filas.map(f => ({ ...f, descuento: f.descuento === null ? null : Number(f.descuento),
    estado: f.estado === 'Reservado' && f.fecha_visita < hoy ? 'Vencido' : f.estado, es_hoy: f.fecha_visita === hoy, inscrita: !!f.cliente_id }));
  const usados = lista.filter(f => f.estado === 'Usado');
  return {
    config: config(), filas: lista,
    resumen: { hoy: lista.filter(f => f.es_hoy && f.estado === 'Reservado').length, proximos: lista.filter(f => f.estado === 'Reservado' && f.fecha_visita > hoy).length,
      vinieron: usados.length, inscritas: usados.filter(f => f.inscrita).length }
  };
}

// Recepción marca su ingreso (solo el día elegido y una vez)
async function usar(id, usuarioId) {
  const [[p]] = await pool.query("SELECT id, nombre, estado, DATE_FORMAT(fecha_visita, '%Y-%m-%d') AS fecha FROM pases_invitada WHERE id = ?", [Number(id) || 0]);
  if (!p) throw new AppError('No encontramos ese pase.', 404);
  if (p.estado === 'Usado') throw new AppError('Ese pase ya se usó.', 409);
  if (p.estado !== 'Reservado') throw new AppError('Ese pase ya no es válido.', 409);
  const hoy = fechaLocal();
  if (p.fecha !== hoy) throw new AppError(p.fecha > hoy ? `Su pase es para el ${fechaLarga(p.fecha)}.` : `Su pase era para el ${fechaLarga(p.fecha)} y ya venció.`, 409);
  const [r] = await pool.query("UPDATE pases_invitada SET estado = 'Usado', usado_en = NOW(), usado_por = ?, descuento = ? WHERE id = ? AND estado = 'Reservado'",
    [usuarioId || null, config().descuento, p.id]);
  if (!r.affectedRows) throw new AppError('Ese pase ya se usó.', 409);
  require('../sockets/web').avisarWeb(['comunidad']);
  return { id: p.id, nombre: p.nombre };
}

// Tarea de cada hora: al día siguiente de su visita, el correo con el descuento (válido 48 horas)
async function enviarOfertas() {
  const [filas] = await pool.query(
    `SELECT id, nombre, correo, descuento FROM pases_invitada
      WHERE estado = 'Usado' AND oferta_enviada_en IS NULL AND cliente_id IS NULL AND DATE(usado_en) < CURDATE()`);
  let enviados = 0;
  for (const p of filas) {
    const descuento = Number(p.descuento) || 0;
    const hasta = new Date(Date.now() + HORAS_OFERTA * 3600 * 1000);
    const textoHasta = `${String(hasta.getDate()).padStart(2, '0')}/${String(hasta.getMonth() + 1).padStart(2, '0')} a las ${String(hasta.getHours()).padStart(2, '0')}:${String(hasta.getMinutes()).padStart(2, '0')}`;
    const ok = await require('./emailService').enviarComprobante({
      correo: p.correo, nombre: p.nombre, titulo: '¿Te gustó tu día en ' + marca() + '?',
      intro: descuento > 0 ? `Inscríbete hasta el ${textoHasta} y ahorra S/ ${descuento.toFixed(2)} en tu primera membresía.` : 'Te esperamos para seguir entrenando juntas.',
      filas: descuento > 0 ? [['Tu descuento', `S/ ${descuento.toFixed(2)}`], ['Válido hasta', textoHasta]] : [],
      nota: 'Inscríbete en la página web (Membresías) o en recepción con tu DNI: el descuento sale solo.'
    }).catch(() => false);
    await pool.query('UPDATE pases_invitada SET oferta_enviada_en = NOW(), oferta_hasta = ? WHERE id = ?', [hasta, p.id]);
    if (ok !== false) enviados++;
  }
  // Los reservados de días pasados quedan vencidos
  await pool.query("UPDATE pases_invitada SET estado = 'Vencido' WHERE estado = 'Reservado' AND fecha_visita < CURDATE()");
  return enviados;
}

// Descuento de invitada vigente para un DNI: desde su visita hasta 48 horas después del correo de la oferta
async function ofertaPara(documento) {
  if (!documento) return null;
  const [[p]] = await pool.query(
    `SELECT id, descuento, DATE_FORMAT(COALESCE(oferta_hasta, usado_en + INTERVAL 3 DAY), '%Y-%m-%d %H:%i') AS hasta FROM pases_invitada
      WHERE documento = ? AND estado = 'Usado' AND cliente_id IS NULL AND descuento > 0
        AND COALESCE(oferta_hasta, usado_en + INTERVAL 3 DAY) >= NOW()`, [String(documento)]);
  return p ? { id: p.id, descuento: Number(p.descuento), hasta: p.hasta } : null;
}
// Precio de la inscripción con el descuento de invitada (nunca menos de S/ 1)
async function precioConOferta(precio, documento) {
  const o = await ofertaPara(documento);
  if (!o) return { precio, oferta: null };
  return { precio: Math.max(1, Math.round((Number(precio) - o.descuento) * 100) / 100), oferta: o };
}
async function marcarInscrita(ofertaId, clienteId, pagoId) {
  await pool.query('UPDATE pases_invitada SET cliente_id = ?, pago_id = ? WHERE id = ? AND cliente_id IS NULL', [clienteId, pagoId, ofertaId]);
  require('../sockets/web').avisarWeb(['comunidad']);
}

module.exports = { config, guardarConfig, pedir, listar, usar, enviarOfertas, ofertaPara, precioConOferta, marcarInscrita, DIAS_ANTICIPACION };
