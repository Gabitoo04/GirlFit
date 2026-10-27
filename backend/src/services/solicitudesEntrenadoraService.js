// =============================================
// GIRL FIT - Solicitudes para entrenar con una entrenadora
// =============================================
// La clienta elige con quién entrenar desde la web (Mi cuenta). La solicitud le llega a la entrenadora: aviso en
// la campana del panel y correo, si su ficha está ligada a una cuenta del sistema (entrenadoras.usuario_id); si no,
// le llega a quienes tienen el módulo Solicitudes (recepción). La entrenadora o recepción la aceptan o rechazan y
// la clienta recibe la respuesta por correo y en Mi cuenta. Nunca se borra: se cancela o se finaliza.
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const validar = require('../utils/validar');
const notificaciones = require('./notificacionesService');
const emailService = require('./emailService');

const OBJETIVOS = ['Bajar de peso', 'Ganar fuerza o músculo', 'Tonificar', 'Mejorar mi resistencia', 'Rehabilitación o postura', 'Empezar desde cero'];
const HORARIOS = ['Mañana (6 a. m. – 12 m.)', 'Tarde (12 m. – 6 p. m.)', 'Noche (6 p. m. – 10 p. m.)', 'Cualquier horario'];

const avisar = () => require('../sockets/web').avisarWeb(['solicitudes', 'cuentas']);
const enSegundoPlano = (nombre, fn) => setImmediate(() => fn().catch(e => console.error(`[solicitudes] ${nombre}:`, e.message)));
const primerNombre = (t) => String(t || '').trim().split(/\s+/)[0] || '';
const deLa = (genero) => (genero === 'Masculino' ? 'el entrenador' : 'la entrenadora');

// ---------- Desde Mi cuenta (web) ----------
async function crear(clienteId, datos = {}) {
  const entrenadoraId = validar.entero(datos.entrenadora_id, { campo: 'La entrenadora', min: 1 });
  const objetivo = OBJETIVOS.includes(datos.objetivo) ? datos.objetivo : null;
  const horario = HORARIOS.includes(datos.horario) ? datos.horario : null;
  if (!objetivo) throw new AppError('Elige tu objetivo.');
  if (!horario) throw new AppError('Elige en qué horario prefieres entrenar.');
  const mensaje = validar.textoLibre(datos.mensaje, { campo: 'El mensaje', max: 300 }) || null;

  const [[e]] = await pool.query(
    `SELECT e.id, e.nombre, e.genero, e.usuario_id, u.correo AS usuario_correo, u.nombre AS usuario_nombre
     FROM entrenadoras e LEFT JOIN usuarios u ON u.id = e.usuario_id AND u.estado = 'Activo'
     WHERE e.id = ? AND e.estado = 'Activo'`, [entrenadoraId]);
  if (!e) throw new AppError('Esa entrenadora ya no está disponible. Elige otra.', 404);

  const [[c]] = await pool.query(
    `SELECT c.id, c.nombre, c.telefono, c.correo,
            (SELECT COUNT(*) FROM clientes_membresias m WHERE m.cliente_id = c.id AND m.estado = 'Activa' AND m.fecha_vencimiento >= CURDATE()) AS vigentes
     FROM clientes c WHERE c.id = ? AND c.estado = 'Activo'`, [clienteId]);
  if (!c) throw new AppError('Tu cuenta no está disponible. Acércate a recepción.', 404);
  if (!Number(c.vigentes)) throw new AppError('Para elegir entrenadora necesitas una membresía vigente. Renuévala en Membresías.', 409);
  // Cada entrenadora puede atender solo a ciertas membresías (sin lista = todas)
  const [permitidas] = await pool.query(
    'SELECT m.id, m.nombre FROM entrenadora_membresias em JOIN membresias m ON m.id = em.membresia_id WHERE em.entrenadora_id = ? ORDER BY m.duracion_dias', [e.id]);
  if (permitidas.length) {
    const suyas = await membresiasVigentes(clienteId);
    if (!permitidas.some(p => suyas.includes(p.id))) {
      throw new AppError(`${e.nombre} está disponible con: ${permitidas.map(p => p.nombre).join(', ')}. Mejora tu membresía o elige a otra persona del equipo.`, 403);
    }
  }

  const [abiertas] = await pool.query(
    `SELECT s.entrenadora_id, s.estado, e.nombre FROM solicitudes_entrenadora s JOIN entrenadoras e ON e.id = s.entrenadora_id
     WHERE s.cliente_id = ? AND s.estado IN ('Pendiente', 'Aceptada')`, [clienteId]);
  const pendiente = abiertas.find(s => s.estado === 'Pendiente');
  if (pendiente) throw new AppError(`Ya le enviaste una solicitud a ${pendiente.nombre}. Espera su respuesta o cancélala en Mi cuenta para elegir a otra persona.`, 409);
  if (abiertas.some(s => s.estado === 'Aceptada' && s.entrenadora_id === e.id)) throw new AppError(`Ya entrenas con ${e.nombre}.`, 409);

  const [r] = await pool.query(
    'INSERT INTO solicitudes_entrenadora (cliente_id, entrenadora_id, objetivo, horario, mensaje) VALUES (?, ?, ?, ?, ?)',
    [clienteId, e.id, objetivo, horario, mensaje]);

  // Aviso en la campana: solo para la entrenadora si tiene cuenta; si no, para quien tenga el módulo Solicitudes
  const cuenta = e.usuario_id && e.usuario_correo ? e.usuario_id : null;
  await notificaciones.crear({
    tipo: 'entrenadora',
    titulo: cuenta ? `${primerNombre(c.nombre)} quiere entrenar contigo` : `${primerNombre(c.nombre)} quiere entrenar con ${e.nombre}`,
    detalle: `${objetivo} · ${horario}`,
    opcion: 'solicitudes', usuario_id: cuenta, enlace: '/solicitudes', clave: `solicitud:${r.insertId}`
  });
  if (cuenta) {
    enSegundoPlano('correo a la entrenadora', () => emailService.enviarComprobante({
      correo: e.usuario_correo, nombre: primerNombre(e.usuario_nombre || e.nombre), titulo: 'Nueva solicitud para entrenar',
      intro: `${c.nombre} eligió entrenar contigo desde la página web de GIRL FIT.`,
      filas: [['Clienta', c.nombre], ['Objetivo', objetivo], ['Horario que prefiere', horario], ['Mensaje', mensaje], ['Celular', c.telefono]],
      nota: 'Acéptala o recházala en el panel de GIRL FIT → Solicitudes. Ella recibirá tu respuesta por correo.'
    }));
  }
  avisar();
  return { id: r.insertId, entrenadora: e.nombre, estado: 'Pendiente', con_aviso: !!cuenta };
}

// Membresías del catálogo que la clienta tiene vigentes hoy (las antiguas sin catalogo_id se reconocen por el nombre)
async function membresiasVigentes(clienteId) {
  const [filas] = await pool.query(
    `SELECT DISTINCT COALESCE(cm.catalogo_id, (SELECT m.id FROM membresias m WHERE m.nombre = cm.tipo AND m.estado <> 'Eliminado' LIMIT 1)) AS id
     FROM clientes_membresias cm WHERE cm.cliente_id = ? AND cm.estado = 'Activa' AND cm.fecha_inicio <= CURDATE() AND cm.fecha_vencimiento >= CURDATE()`, [clienteId]);
  return filas.map(f => f.id).filter(Boolean);
}

// Solicitudes de una clienta (las 5 últimas) para Mi cuenta
async function deCliente(clienteId) {
  const [filas] = await pool.query(
    `SELECT s.id, s.objetivo, s.horario, s.estado, s.respuesta, DATE_FORMAT(s.creado_en, '%Y-%m-%d') AS fecha,
            e.id AS entrenadora_id, e.nombre AS entrenadora, e.genero, e.especialidad, e.foto
     FROM solicitudes_entrenadora s JOIN entrenadoras e ON e.id = s.entrenadora_id
     WHERE s.cliente_id = ? AND s.estado <> 'Cancelada' ORDER BY s.id DESC LIMIT 5`, [clienteId]);
  return filas;
}

async function cancelar(clienteId, id) {
  const [r] = await pool.query(
    "UPDATE solicitudes_entrenadora SET estado = 'Cancelada' WHERE id = ? AND cliente_id = ? AND estado = 'Pendiente'", [id, clienteId]);
  if (!r.affectedRows) throw new AppError('Esa solicitud ya fue respondida o no existe.', 404);
  await pool.query("UPDATE notificaciones SET eliminado_en = NOW() WHERE clave = ? AND eliminado_en IS NULL", [`solicitud:${id}`]);
  avisar();
  return { success: true };
}

// ---------- Panel (módulo Solicitudes) ----------
// La entrenadora con cuenta ligada ve solo las suyas; recepción y el Admin, todas
async function fichasDelUsuario(usuarioId, perfil) {
  if (perfil === 'Admin') return null;
  const [filas] = await pool.query("SELECT id FROM entrenadoras WHERE usuario_id = ? AND estado <> 'Eliminado'", [usuarioId]);
  return filas.length ? filas.map(f => f.id) : null;
}

async function listar({ usuarioId, perfil, estado }) {
  const propias = await fichasDelUsuario(usuarioId, perfil);
  const condiciones = ["s.estado <> 'Cancelada'"];
  const params = [];
  if (propias) { condiciones.push('s.entrenadora_id IN (?)'); params.push(propias); }
  if (estado === 'Pendiente') condiciones.push("s.estado = 'Pendiente'");
  else if (estado === 'Respondidas') condiciones.push("s.estado <> 'Pendiente'");
  const [filas] = await pool.query(
    `SELECT s.id, s.objetivo, s.horario, s.mensaje, s.estado, s.respuesta, s.creado_en, s.respondido_en,
            c.id AS cliente_id, c.nombre AS cliente, c.telefono, c.correo,
            e.id AS entrenadora_id, e.nombre AS entrenadora, u.nombre AS respondido_por,
            (SELECT DATE_FORMAT(MAX(m.fecha_vencimiento), '%Y-%m-%d') FROM clientes_membresias m WHERE m.cliente_id = c.id AND m.estado = 'Activa') AS vence
     FROM solicitudes_entrenadora s
     JOIN clientes c ON c.id = s.cliente_id JOIN entrenadoras e ON e.id = s.entrenadora_id
     LEFT JOIN usuarios u ON u.id = s.respondido_por
     WHERE ${condiciones.join(' AND ')} ORDER BY s.estado = 'Pendiente' DESC, s.id DESC LIMIT 200`, params);
  const [[{ pendientes }]] = await pool.query(
    `SELECT COUNT(*) AS pendientes FROM solicitudes_entrenadora s WHERE s.estado = 'Pendiente'${propias ? ' AND s.entrenadora_id IN (?)' : ''}`,
    propias ? [propias] : []);
  return { solo_mias: !!propias, pendientes: Number(pendientes), solicitudes: filas };
}

async function responder(id, { estado, respuesta } = {}, { usuarioId, perfil }) {
  if (!['Aceptada', 'Rechazada'].includes(estado)) throw new AppError('Elige si aceptas o rechazas la solicitud.');
  const nota = validar.textoLibre(respuesta, { campo: 'El mensaje para la clienta', max: 255 }) || null;
  const [[s]] = await pool.query(
    `SELECT s.id, s.cliente_id, s.entrenadora_id, s.estado, s.horario, e.nombre AS entrenadora, e.genero,
            c.nombre AS cliente, COALESCE(NULLIF(c.correo, ''), c.apoderado_correo) AS correo
     FROM solicitudes_entrenadora s JOIN entrenadoras e ON e.id = s.entrenadora_id JOIN clientes c ON c.id = s.cliente_id
     WHERE s.id = ?`, [id]);
  if (!s) throw new AppError('Solicitud no encontrada.', 404);
  const propias = await fichasDelUsuario(usuarioId, perfil);
  if (propias && !propias.includes(s.entrenadora_id)) throw new AppError('Esta solicitud es para otra entrenadora.', 403);
  if (s.estado !== 'Pendiente') throw new AppError(`Esta solicitud ya fue ${s.estado === 'Cancelada' ? 'cancelada por la clienta' : 'respondida'}.`, 409);

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(
      'UPDATE solicitudes_entrenadora SET estado = ?, respuesta = ?, respondido_por = ?, respondido_en = NOW() WHERE id = ?',
      [estado, nota, usuarioId, id]);
    // Al aceptar una nueva, la entrenadora anterior deja de estar asignada
    if (estado === 'Aceptada') {
      await conn.query(
        "UPDATE solicitudes_entrenadora SET estado = 'Finalizada' WHERE cliente_id = ? AND estado = 'Aceptada' AND id <> ?", [s.cliente_id, id]);
    }
    await conn.commit();
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }

  if (s.correo) {
    const acepto = estado === 'Aceptada';
    enSegundoPlano('respuesta a la clienta', () => emailService.enviarComprobante({
      correo: s.correo, nombre: primerNombre(s.cliente),
      titulo: acepto ? `${s.entrenadora} aceptó entrenar contigo` : 'Respuesta a tu solicitud',
      intro: acepto
        ? `¡Buenas noticias! ${s.entrenadora} aceptó ser tu ${s.genero === 'Masculino' ? 'entrenador' : 'entrenadora'}. Acércate al gimnasio en tu horario para empezar.`
        : `Por ahora ${deLa(s.genero)} ${s.entrenadora} no tiene espacio en su horario. Puedes elegir a otra persona del equipo desde la página web.`,
      filas: [['Horario que elegiste', s.horario], ['Mensaje', nota]],
      nota: 'Mira el estado de tus solicitudes en Mi cuenta.'
    }));
  }
  await pool.query("UPDATE notificaciones SET eliminado_en = NOW() WHERE clave = ? AND eliminado_en IS NULL", [`solicitud:${id}`]);
  require('../sockets/web').avisarWeb(['notificaciones']);
  avisar();
  return { id: Number(id), estado, cliente: s.cliente, entrenadora: s.entrenadora };
}

module.exports = { OBJETIVOS, HORARIOS, membresiasVigentes, crear, deCliente, cancelar, listar, responder };
