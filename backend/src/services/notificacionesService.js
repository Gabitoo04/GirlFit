// =============================================
// GIRL FIT - Centro de notificaciones del panel (campana junto a la foto)
// =============================================
// Avisos: ventas y pagos web (inscripción, renovación, pedido por recoger) y alertas del negocio (stock bajo,
// membresías por vencer, reclamo nuevo). Cada aviso pide un módulo (opcion): lo ven quienes tienen ese permiso
// (el Admin ve todo). "clave" evita repetirlo. Leído es por persona. En tiempo real (área "notificaciones").
// usuario_id: aviso solo para esa persona (por ejemplo, la entrenadora que eligió una clienta); el Admin ve todo.
// Crear un aviso nunca debe hacer fallar la venta, el reclamo o la tarea que lo origina.
const { pool } = require('../config/db');
const { obtenerRutasPerfil } = require('../middlewares/authMiddleware');

const DIAS_VISIBLES = 30;
const LIMITE = 30;
const soles = (n) => 'S/ ' + Number(n || 0).toFixed(2);

async function crear({ tipo, titulo, detalle = null, enlace = null, opcion = null, usuario_id = null, clave = null }) {
  try {
    const [r] = await pool.query(
      'INSERT IGNORE INTO notificaciones (tipo, titulo, detalle, enlace, opcion, usuario_id, clave) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [tipo, String(titulo).slice(0, 150), detalle ? String(detalle).slice(0, 255) : null, enlace, opcion, usuario_id, clave]);
    if (r.affectedRows) require('../sockets/web').avisarWeb(['notificaciones']);
    return r.insertId || null;
  } catch (e) {
    console.error('[notificaciones] No se pudo crear el aviso:', e.message);
    return null;
  }
}

// ---------- Avisos de cada evento ----------
// "Gabriel Roque": primer nombre y primer apellido, con mayúscula inicial (RENIEC los entrega en mayúsculas)
const capital = (t) => String(t || '').toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
function nombreCorto(c) {
  const nombre = (c.nombres || c.nombre || '').trim().split(/\s+/)[0] || '';
  const apellido = (c.apellidos || '').trim().split(/\s+/)[0] || (c.nombres ? '' : (c.nombre || '').trim().split(/\s+/)[1] || '');
  return capital([nombre, apellido].filter(Boolean).join(' ')) || 'Una clienta';
}
async function datosPago(pagoId) {
  const [[p]] = await pool.query('SELECT p.monto, c.nombre, c.nombres, c.apellidos FROM pagos p JOIN clientes c ON c.id = p.cliente_id WHERE p.id = ?', [pagoId]);
  return p ? { monto: p.monto, nombre: nombreCorto(p) } : { monto: 0, nombre: 'Una clienta' };
}
const VENTAS_WEB = {
  inscripcion: { icono: 'inscripcion', titulo: (p) => `🎉 ${p.nombre} se unió a GIRL FIT`, tipo: 'Inscripción web', opcion: 'pagos', enlace: '/pagos' },
  renovacion: { icono: 'renovacion', titulo: (p) => `${p.nombre} renovó su membresía`, tipo: 'Renovación web', opcion: 'pagos', enlace: '/pagos' },
  pedido: { icono: 'pedido', titulo: (p) => `${p.nombre} hizo un pedido web`, tipo: 'Por recoger', opcion: 'historial_ventas', enlace: '/historial_ventas' }
};
async function ventaWeb(tipo, pagoId, detalleExtra = '') {
  const v = VENTAS_WEB[tipo];
  if (!v || !pagoId) return null;
  const p = await datosPago(pagoId);
  return crear({ tipo: v.icono, titulo: v.titulo(p), detalle: [v.tipo, soles(p.monto), detalleExtra].filter(Boolean).join(' · '), opcion: v.opcion, enlace: v.enlace, clave: `pago:${pagoId}` });
}

async function stockBajo(productos, fecha) {
  for (const p of productos) {
    await crear({
      tipo: 'stock', titulo: p.stock <= 0 ? `Agotado: ${p.nombre}` : `Stock bajo: ${p.nombre}`,
      detalle: p.stock <= 0 ? 'Ya no se muestra como disponible en la tienda web' : `Quedan ${p.stock} (mínimo ${p.stock_minimo})`,
      opcion: 'productos', enlace: '/productos', clave: `stock:${p.id}:${fecha}`
    });
  }
}

async function porVencer(fecha) {
  const [[c]] = await pool.query(
    `SELECT SUM(fecha_vencimiento = CURDATE()) AS hoy, SUM(fecha_vencimiento = CURDATE() + INTERVAL 1 DAY) AS manana
     FROM clientes_membresias WHERE estado = 'Activa' AND fecha_vencimiento BETWEEN CURDATE() AND CURDATE() + INTERVAL 1 DAY`);
  const hoy = Number(c.hoy || 0), manana = Number(c.manana || 0);
  if (!hoy && !manana) return null;
  const partes = [hoy && `${hoy} vence${hoy === 1 ? '' : 'n'} hoy`, manana && `${manana} vence${manana === 1 ? '' : 'n'} mañana`].filter(Boolean);
  return crear({
    tipo: 'vencimiento', titulo: `Membresías por vencer: ${partes.join(' y ')}`, detalle: 'Recuérdales renovar (Reportes → Por vencer)',
    opcion: 'reportes', enlace: '/reportes', clave: `vence:${fecha}`
  });
}

// Rutinas cuya fecha límite llegó (hoy) o ya pasó sin una nueva: la entrenadora debe renovarlas
async function rutinasPorRenovar(fecha) {
  const [[c]] = await pool.query(
    `SELECT COUNT(*) AS n FROM cliente_rutinas a JOIN clientes cl ON cl.id = a.cliente_id
     WHERE a.estado = 'Activa' AND a.vence <= CURDATE() AND cl.estado = 'Activo'`);
  const n = Number(c.n || 0);
  if (!n) return null;
  return crear({
    tipo: 'rutina', titulo: `Rutinas por renovar: ${n} clienta${n === 1 ? '' : 's'}`, detalle: 'Su rutina llegó a la fecha límite. Asígnales una nueva en Rutinas.',
    opcion: 'rutinas', enlace: '/rutinas', clave: `rutinas:${fecha}`
  });
}

async function reclamoNuevo({ id, codigo, tipo, nombre, fecha_limite }) {
  return crear({
    tipo: 'reclamo', titulo: `${/queja/i.test(tipo || '') ? 'Nueva queja' : 'Nuevo reclamo'} ${codigo}: ${nombre}`,
    detalle: fecha_limite ? `Responder hasta el ${String(fecha_limite).slice(0, 10).split('-').reverse().join('/')}` : null,
    opcion: 'reclamaciones', enlace: '/reclamaciones', clave: `reclamo:${id}`
  });
}

// La cámara vio a una clienta que pasó el límite de permanencia (permanenciaService)
async function permanencia({ asistenciaId, cliente, hora, limite, enviado }) {
  return crear({
    tipo: 'permanencia', titulo: `${nombreCorto(cliente)} lleva más de ${limite} entrenando`,
    detalle: `Ingresó a las ${hora} · ${enviado ? 'se le envió un correo para que descanse' : 'no tiene correo: avísale en recepción'}`,
    opcion: 'asistencias', enlace: '/asistencias', clave: `permanencia:${asistenciaId}`
  });
}

// ---------- Para el panel ----------
// Módulos que puede ver y avisos dirigidos a otra persona (esos solo los ve su destinataria y el Admin)
async function filtroPermisos(perfil, usuarioId) {
  if (perfil === 'Admin') return { sql: '', params: [] };
  const rutas = [...await obtenerRutasPerfil(perfil)];
  const persona = ' AND (n.usuario_id IS NULL OR n.usuario_id = ?)';
  return rutas.length
    ? { sql: ' AND (n.opcion IS NULL OR n.opcion IN (?))' + persona, params: [rutas, usuarioId] }
    : { sql: ' AND n.opcion IS NULL' + persona, params: [usuarioId] };
}

async function listar(usuarioId, perfil) {
  const f = await filtroPermisos(perfil, usuarioId);
  const [filas] = await pool.query(
    `SELECT n.id, n.tipo, n.titulo, n.detalle, n.enlace, n.creado_en, l.leida_en IS NOT NULL AS leida
     FROM notificaciones n LEFT JOIN notificaciones_leidas l ON l.notificacion_id = n.id AND l.usuario_id = ?
     WHERE n.eliminado_en IS NULL AND n.creado_en >= NOW() - INTERVAL ? DAY${f.sql}
     ORDER BY n.creado_en DESC, n.id DESC LIMIT ?`, [usuarioId, DIAS_VISIBLES, ...f.params, LIMITE]);
  const [[c]] = await pool.query(
    `SELECT COUNT(*) AS n FROM notificaciones n LEFT JOIN notificaciones_leidas l ON l.notificacion_id = n.id AND l.usuario_id = ?
     WHERE l.leida_en IS NULL AND n.eliminado_en IS NULL AND n.creado_en >= NOW() - INTERVAL ? DAY${f.sql}`, [usuarioId, DIAS_VISIBLES, ...f.params]);
  return { no_leidas: Number(c.n), notificaciones: filas.map(n => ({ ...n, leida: !!n.leida })) };
}

async function marcarLeida(usuarioId, id) {
  await pool.query('INSERT IGNORE INTO notificaciones_leidas (notificacion_id, usuario_id) SELECT id, ? FROM notificaciones WHERE id = ?', [usuarioId, id]);
}
async function marcarTodas(usuarioId, perfil) {
  const f = await filtroPermisos(perfil, usuarioId);
  await pool.query(
    `INSERT IGNORE INTO notificaciones_leidas (notificacion_id, usuario_id)
     SELECT n.id, ? FROM notificaciones n WHERE n.eliminado_en IS NULL AND n.creado_en >= NOW() - INTERVAL ? DAY${f.sql}`, [usuarioId, DIAS_VISIBLES, ...f.params]);
}

module.exports = { crear, ventaWeb, stockBajo, porVencer, rutinasPorRenovar, reclamoNuevo, permanencia, listar, marcarLeida, marcarTodas };
