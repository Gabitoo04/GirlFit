// =============================================
// GIRL FIT - Centro de notificaciones del panel (campana junto a la foto)
// =============================================
// Avisos: ventas y pagos web (inscripción, renovación, pedido por recoger) y alertas del negocio (stock bajo,
// membresías por vencer, socias que dejaron de venir, reclamo nuevo). Cada aviso pide un módulo (opcion): lo ven quienes tienen ese permiso
// (el Admin ve todo). "clave" evita repetirlo. Leído es por persona. En tiempo real (área "notificaciones").
// Crear un aviso nunca debe hacer fallar la venta, el reclamo o la tarea que lo origina.
const { marca } = require('../utils/marca');
const { pool } = require('../config/db');
const { obtenerRutasPerfil } = require('../middlewares/authMiddleware');

const DIAS_VISIBLES = 30;
const LIMITE = 30;
const soles = (n) => 'S/ ' + Number(n || 0).toFixed(2);

async function crear({ tipo, titulo, detalle = null, enlace = null, opcion = null, clave = null }) {
  try {
    const [r] = await pool.query(
      'INSERT IGNORE INTO notificaciones (tipo, titulo, detalle, enlace, opcion, clave) VALUES (?, ?, ?, ?, ?, ?)',
      [tipo, String(titulo).slice(0, 150), detalle ? String(detalle).slice(0, 255) : null, enlace, opcion, clave]);
    if (r.affectedRows) {
      require('../sockets/web').avisarWeb(['notificaciones']);
      // Cada aviso nuevo de la campana también queda en la bitácora (lo genera el sistema)
      require('./bitacoraService').sistema('AVISO', `Aviso en la campana: ${String(titulo).slice(0, 150)}`, { modulo: opcion || 'notificaciones', detalle: detalle ? { detalle: String(detalle).slice(0, 255) } : undefined }).catch(() => {});
    }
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
  inscripcion: { icono: 'inscripcion', titulo: (p) => `🎉 ${p.nombre} se unió a ${marca()}`, tipo: 'Inscripción web', opcion: 'pagos', enlace: '/pagos' },
  renovacion: { icono: 'renovacion', titulo: (p) => `${p.nombre} renovó su membresía`, tipo: 'Renovación web', opcion: 'pagos', enlace: '/pagos' },
  pedido: { icono: 'pedido', titulo: (p) => `${p.nombre} hizo un pedido web`, tipo: 'Por recoger', opcion: 'tienda_online', enlace: '/tienda_online' }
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
    opcion: 'reportes', enlace: '/reportes?lista=vencer', clave: `vence:${fecha}`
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

// Socias con membresía vigente que dejaron de venir: avisa el día en que cumplen DIAS_SIN_VENIR sin un ingreso
// (o sin venir nunca desde que se inscribieron), para que recepción les escriba antes de que no renueven.
// Una sola vez al día y solo si hay alguna nueva; la lista completa está en Reportes → Clientas para contactar.
const DIAS_SIN_VENIR = 14;
async function sociasSinVenir(fecha) {
  const [[c]] = await pool.query(
    `SELECT COUNT(*) AS total, COALESCE(SUM(x.desde = CURDATE() - INTERVAL ? DAY), 0) AS nuevas
       FROM (SELECT c.id, DATE(COALESCE(MAX(a.fecha_hora), ins.inicio)) AS desde
               FROM clientes c
               JOIN clientes_membresias cm ON cm.cliente_id = c.id AND cm.estado = 'Activa' AND cm.fecha_inicio <= CURDATE() AND cm.fecha_vencimiento >= CURDATE()
               JOIN (SELECT cliente_id, MIN(fecha_inicio) AS inicio FROM clientes_membresias WHERE estado <> 'Cancelada' GROUP BY cliente_id) ins ON ins.cliente_id = c.id
               LEFT JOIN asistencias a ON a.cliente_id = c.id AND a.estado = 'Ingreso Exitoso'
              WHERE c.estado = 'Activo'
              GROUP BY c.id, ins.inicio) x
      WHERE x.desde <= CURDATE() - INTERVAL ? DAY`, [DIAS_SIN_VENIR, DIAS_SIN_VENIR]);
  const nuevas = Number(c.nuevas || 0), total = Number(c.total || 0);
  if (!nuevas) return null;
  return crear({
    tipo: 'inactivas', titulo: `${nuevas === 1 ? '1 socia dejó' : `${nuevas} socias dejaron`} de venir`,
    detalle: `${nuevas === 1 ? 'Cumple' : 'Cumplen'} ${DIAS_SIN_VENIR} días sin entrenar${total > nuevas ? ` (en total ${total})` : ''}. Escríbeles antes de que venza su membresía.`,
    opcion: 'reportes', enlace: '/reportes?lista=inactivas', clave: `inactivas:${fecha}`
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
async function filtroPermisos(perfil) {
  if (perfil === 'Admin') return { sql: '', params: [] };
  const rutas = [...await obtenerRutasPerfil(perfil)];
  return rutas.length ? { sql: ' AND (n.opcion IS NULL OR n.opcion IN (?))', params: [rutas] } : { sql: ' AND n.opcion IS NULL', params: [] };
}

async function listar(usuarioId, perfil) {
  const f = await filtroPermisos(perfil);
  const [filas] = await pool.query(
    `SELECT n.id, n.tipo, n.titulo, n.detalle, n.enlace, n.creado_en, l.leida_en IS NOT NULL AS leida
     FROM notificaciones n LEFT JOIN notificaciones_leidas l ON l.notificacion_id = n.id AND l.usuario_id = ?
     WHERE n.eliminado_en IS NULL AND n.creado_en >= NOW() - INTERVAL ? DAY${f.sql}
     ORDER BY n.creado_en DESC, n.id DESC LIMIT ?`, [usuarioId, DIAS_VISIBLES, ...f.params, LIMITE]);
  const [[c]] = await pool.query(
    `SELECT COUNT(*) AS n FROM notificaciones n LEFT JOIN notificaciones_leidas l ON l.notificacion_id = n.id AND l.usuario_id = ?
     WHERE l.leida_en IS NULL AND n.eliminado_en IS NULL AND n.creado_en >= NOW() - INTERVAL ? DAY${f.sql}`, [usuarioId, DIAS_VISIBLES, ...f.params]);
  // No leídos por módulo (para el circulito del menú lateral): "/pagos" -> pagos, "/reportes?x" -> reportes
  const [grupos] = await pool.query(
    `SELECT n.enlace, COUNT(*) AS n FROM notificaciones n LEFT JOIN notificaciones_leidas l ON l.notificacion_id = n.id AND l.usuario_id = ?
     WHERE l.leida_en IS NULL AND n.eliminado_en IS NULL AND n.enlace IS NOT NULL AND n.creado_en >= NOW() - INTERVAL ? DAY${f.sql}
     GROUP BY n.enlace`, [usuarioId, DIAS_VISIBLES, ...f.params]);
  const por_modulo = {};
  for (const g of grupos) {
    const modulo = moduloDe(g.enlace);
    if (modulo) por_modulo[modulo] = (por_modulo[modulo] || 0) + Number(g.n);
  }
  return { no_leidas: Number(c.n), notificaciones: filas.map(n => ({ ...n, leida: !!n.leida })), por_modulo };
}
const moduloDe = (enlace) => { const m = /^\/([a-z0-9_-]+)/i.exec(String(enlace || '')); return m ? m[1].toLowerCase() : null; };

// Al entrar a un módulo, sus avisos quedan leídos (el circulito del menú y la campana bajan solos)
async function marcarModulo(usuarioId, perfil, modulo) {
  const m = String(modulo || '').toLowerCase();
  if (!/^[a-z0-9_-]{1,60}$/.test(m)) return;
  const f = await filtroPermisos(perfil);
  await pool.query(
    `INSERT IGNORE INTO notificaciones_leidas (notificacion_id, usuario_id)
     SELECT n.id, ? FROM notificaciones n WHERE n.eliminado_en IS NULL AND n.creado_en >= NOW() - INTERVAL ? DAY
       AND (n.enlace = ? OR n.enlace LIKE ?)${f.sql}`, [usuarioId, DIAS_VISIBLES, '/' + m, '/' + m + '?%', ...f.params]);
}

async function marcarLeida(usuarioId, id) {
  await pool.query('INSERT IGNORE INTO notificaciones_leidas (notificacion_id, usuario_id) SELECT id, ? FROM notificaciones WHERE id = ?', [usuarioId, id]);
}
async function marcarTodas(usuarioId, perfil) {
  const f = await filtroPermisos(perfil);
  await pool.query(
    `INSERT IGNORE INTO notificaciones_leidas (notificacion_id, usuario_id)
     SELECT n.id, ? FROM notificaciones n WHERE n.eliminado_en IS NULL AND n.creado_en >= NOW() - INTERVAL ? DAY${f.sql}`, [usuarioId, DIAS_VISIBLES, ...f.params]);
}

module.exports = { crear, ventaWeb, stockBajo, porVencer, rutinasPorRenovar, sociasSinVenir, DIAS_SIN_VENIR, reclamoNuevo, permanencia, listar, marcarLeida, marcarTodas, marcarModulo };
