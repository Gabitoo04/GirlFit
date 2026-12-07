// =============================================
// GIRL FIT - Clases grupales y reservas
// =============================================
// - Dos tipos de clase: semanal ("Baile · lunes 19:00 · 60 min · 20 cupos", se repite cada semana) o de un solo
//   día (clases.fecha: un evento como "Baile Fitness · martes 13 de octubre · 8:10 a. m.").
// - Cada clase se dicta en fechas concretas (sesiones). La clienta reserva desde "Mi cuenta" las de los
//   próximos 30 días, si su membresía está vigente (y no congelada) ese día.
// - Llena -> queda "En espera". Al cancelar una reserva, sube la primera de la lista de espera (y se le avisa).
// - Las reservas nunca se borran: se cancelan. Se puede cancelar hasta que empieza la clase.
const { marca } = require('../utils/marca');
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const validar = require('../utils/validar');
const { fechaLocal, sumarDias, FECHA } = require('../utils/constantes');
const emailService = require('./emailService');

const DIAS = { 1: 'Lunes', 2: 'Martes', 3: 'Miércoles', 4: 'Jueves', 5: 'Viernes', 6: 'Sábado', 7: 'Domingo' };
const DIAS_RESERVA = 30; // con cuánta anticipación se puede reservar

const diaSemana = (fecha) => { const [a, m, d] = fecha.split('-').map(Number); return ((new Date(a, m - 1, d).getDay() + 6) % 7) + 1; };
const ahora = () => { const d = new Date(); return `${fechaLocal(d)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:00`; };
const hora = (h) => String(h).slice(0, 5);
const avisar = (areas) => require('../sockets/web').avisarWeb(areas);

// ---------- Horario (panel) ----------
function datosClase(d) {
  const nombre = validar.nombreCosa(d.nombre, { campo: 'El nombre de la clase', max: 100 });
  // De un solo día: la fecha manda (el día de la semana sale de ella). Semanal: el día elegido, sin fecha.
  let fecha = null, dia;
  if (d.fecha) {
    fecha = String(d.fecha);
    if (!FECHA.test(fecha)) throw new AppError('Elige la fecha de la clase.');
    const hoy = fechaLocal();
    if (fecha < hoy) throw new AppError('La fecha de la clase ya pasó.');
    require('../utils/validar').fecha(fecha, { campo: 'La fecha de la clase', tipo: 'proximo' });
    if (fecha > sumarDias(hoy, 366)) throw new AppError('La fecha de la clase debe estar dentro del próximo año.');
    dia = diaSemana(fecha);
  } else {
    dia = validar.entero(d.dia_semana, { campo: 'El día', min: 1, max: 7 });
  }
  const h = String(d.hora_inicio || '').trim();
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(h)) throw new AppError('Indica la hora de inicio (HH:MM).');
  return {
    nombre, dia_semana: dia, fecha, hora_inicio: h + ':00',
    descripcion: validar.textoLibre(d.descripcion, { campo: 'La descripción', max: 300, real: true }),
    duracion_min: validar.entero(d.duracion_min, { campo: 'La duración', min: 15, max: 240 }),
    cupos: validar.entero(d.cupos, { campo: 'Los cupos', min: 1, max: 500 }),
    entrenadora_id: d.entrenadora_id ? validar.entero(d.entrenadora_id, { campo: 'La entrenadora', min: 1 }) : null,
    sede_id: d.sede_id ? validar.entero(d.sede_id, { campo: 'La sede', min: 1 }) : null,
    estado: d.estado === 'Inactiva' ? 'Inactiva' : 'Activa'
  };
}

async function listar() {
  const [filas] = await pool.query(
    `SELECT c.*, DATE_FORMAT(c.fecha, '%Y-%m-%d') AS fecha, TIME_FORMAT(c.hora_inicio, '%H:%i') AS hora, e.nombre AS entrenadora, s.nombre AS sede
     FROM clases c LEFT JOIN entrenadoras e ON e.id = c.entrenadora_id LEFT JOIN sedes s ON s.id = c.sede_id
     WHERE c.estado <> 'Eliminada' ORDER BY c.fecha IS NOT NULL, c.fecha, c.dia_semana, c.hora_inicio`);
  return filas.map(c => ({ ...c, dia: DIAS[c.dia_semana], hora_fin: horaFin(c.hora, c.duracion_min) }));
}

// "07:00" + 78 -> "08:18" (hora en que termina)
function horaFin(inicio, minutos) {
  const [h, m] = String(inicio).slice(0, 5).split(':').map(Number);
  const total = h * 60 + m + Number(minutos);
  return `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}
const aMinutos = (t) => { const [h, m] = String(t).slice(0, 5).split(':').map(Number); return h * 60 + m; };

// Clases activas de la misma sede que se cruzan en horario con esta (mismo día de la semana o misma fecha).
// Es un aviso: una sede puede tener varios salones, así que el personal puede guardar igual (confirmar_cruce).
async function cruces(datos, id = null) {
  const [otras] = await pool.query(
    `SELECT id, nombre, dia_semana, DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha, TIME_FORMAT(hora_inicio, '%H:%i') AS hora, duracion_min
     FROM clases WHERE estado = 'Activa' AND sede_id <=> ? AND id <> ? AND (fecha IS NULL OR fecha >= CURDATE())`,
    [datos.sede_id, id || 0]);
  const ini = aMinutos(datos.hora_inicio), fin = ini + Number(datos.duracion_min);
  return otras.filter(o => {
    const mismoDia = datos.fecha && o.fecha ? datos.fecha === o.fecha : o.dia_semana === datos.dia_semana;
    if (!mismoDia) return false;
    const oi = aMinutos(o.hora), of = oi + Number(o.duracion_min);
    return ini < of && oi < fin;
  }).map(o => `${o.nombre} (${o.fecha ? fechaTexto(o.fecha) : 'los ' + DIAS[o.dia_semana].toLowerCase()} de ${o.hora} a ${horaFin(o.hora, o.duracion_min)})`);
}
async function revisarCruces(datos, d, id = null) {
  if (d.confirmar_cruce === true) return;
  const lista = await cruces(datos, id);
  if (lista.length) {
    throw new AppError(`Se cruza en la misma sede con: ${lista.join('; ')}.`, 409, { cruces: lista });
  }
}

// "📅 Nueva clase: Zumba" · "sábado 30 de noviembre a las 9:00 · Resérvala en la app" (sin esperar: no frena el panel)
function avisarClaseNueva(c) {
  const push = require('./pushService');
  const cuando = c.fecha ? fechaTexto(c.fecha) : `todos los ${DIAS[c.dia_semana].toLowerCase()}`;
  push.sociasVigentes().then(ids => push.aClientes(ids, {
    titulo: `📅 Nueva clase: ${c.nombre}`, cuerpo: `${cuando} a las ${String(c.hora_inicio).slice(0, 5)} · Resérvala en la app`, datos: { pestana: 'clases' }
  })).catch(e => console.error('[clases] aviso de clase nueva:', e.message));
}

async function crear(d) {
  const datos = datosClase(d);
  await revisarCruces(datos, d);
  const [r] = await pool.query('INSERT INTO clases SET ?', [datos]);
  avisar(['clases']);
  if (datos.estado !== 'Inactiva') avisarClaseNueva(datos); // notificación en la app a las socias con membresía vigente
  return { id: r.insertId, ...datos };
}

async function actualizar(id, d) {
  const [[antes]] = await pool.query(
    "SELECT nombre, dia_semana, DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha, TIME_FORMAT(hora_inicio, '%H:%i:00') AS hora_inicio, cupos FROM clases WHERE id = ? AND estado <> 'Eliminada'", [id]);
  if (!antes) throw new AppError('Clase no encontrada.', 404);
  const datos = datosClase(d);
  if (datos.estado === 'Activa') await revisarCruces(datos, d, id);
  await pool.query("UPDATE clases SET ? WHERE id = ? AND estado <> 'Eliminada'", [datos, id]);
  // Cambió el día o la hora, o se pausó: las reservas que tenían ya no valen (se cancelan y se les avisa)
  const cambioHorario = datos.dia_semana !== antes.dia_semana || (datos.fecha || null) !== (antes.fecha || null) || datos.hora_inicio !== antes.hora_inicio;
  let reservas_canceladas = 0, ascendidas = 0;
  if (cambioHorario || datos.estado === 'Inactiva') {
    const [futuras] = await pool.query(
      `SELECT r.id, r.fecha, r.cliente_id, cl.nombre, cl.correo, cl.apoderado_correo FROM reservas_clases r JOIN clientes cl ON cl.id = r.cliente_id
       WHERE r.clase_id = ? AND r.estado <> 'Cancelada' AND r.fecha >= CURDATE()`, [id]);
    if (futuras.length) await pool.query("UPDATE reservas_clases SET estado = 'Cancelada', cancelado_en = NOW() WHERE id IN (?)", [futuras.map(x => x.id)]);
    const motivo = datos.estado === 'Inactiva' ? 'ya no se dictará por ahora' : 'cambió de horario: vuelve a reservar en Mi cuenta';
    for (const x of futuras) correo(x, `Cambio en la clase ${antes.nombre}`, `Tu reserva en <strong>${esc(antes.nombre)}</strong> del ${fechaTexto(String(x.fecha).slice(0, 10))} se canceló porque la clase ${motivo}. Disculpa las molestias.`);
    reservas_canceladas = futuras.length;
  } else if (datos.cupos > antes.cupos) {
    ascendidas = await ascenderEspera(Number(id), datos.cupos, datos.nombre);
  }
  avisar(['clases', 'cuentas']);
  return { id: Number(id), ...datos, reservas_canceladas, ascendidas };
}

// Hay más cupos: en cada fecha próxima suben las primeras de la lista de espera hasta llenar la clase
async function ascenderEspera(claseId, cupos, nombre) {
  const [fechas] = await pool.query(
    "SELECT DISTINCT DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha FROM reservas_clases WHERE clase_id = ? AND estado = 'En espera' AND fecha >= CURDATE()", [claseId]);
  let total = 0;
  for (const { fecha } of fechas) {
    const conn = await pool.getConnection();
    let subidas = [];
    try {
      await conn.beginTransaction();
      const [[{ n }]] = await conn.query("SELECT COUNT(*) AS n FROM reservas_clases WHERE clase_id = ? AND fecha = ? AND estado = 'Reservada' FOR UPDATE", [claseId, fecha]);
      const libres = cupos - Number(n);
      if (libres > 0) {
        [subidas] = await conn.query(
          `SELECT r.id, r.cliente_id, cl.nombre, cl.correo, cl.apoderado_correo FROM reservas_clases r JOIN clientes cl ON cl.id = r.cliente_id
            WHERE r.clase_id = ? AND r.fecha = ? AND r.estado = 'En espera' AND cl.estado = 'Activo'
            ORDER BY r.creado_en, r.id LIMIT ? FOR UPDATE`, [claseId, fecha, libres]);
        if (subidas.length) await conn.query("UPDATE reservas_clases SET estado = 'Reservada' WHERE id IN (?)", [subidas.map(x => x.id)]);
      }
      await conn.commit();
    } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
    for (const x of subidas) correo(x, `¡Tienes cupo en ${nombre}!`, `Se abrieron más cupos y tu reserva en <strong>${esc(nombre)}</strong> del ${fechaTexto(fecha)} quedó <strong>confirmada</strong>.`);
    total += subidas.length;
  }
  return total;
}

// Se marca como eliminada y se cancelan las reservas futuras (se avisa a esas clientas)
async function eliminar(id) {
  const [[c]] = await pool.query("SELECT * FROM clases WHERE id = ? AND estado <> 'Eliminada'", [id]);
  if (!c) throw new AppError('Clase no encontrada.', 404);
  const [futuras] = await pool.query(
    `SELECT r.id, r.fecha, r.cliente_id, cl.nombre, cl.correo, cl.apoderado_correo FROM reservas_clases r JOIN clientes cl ON cl.id = r.cliente_id
     WHERE r.clase_id = ? AND r.estado <> 'Cancelada' AND r.fecha >= CURDATE()`, [id]);
  await pool.query("UPDATE clases SET estado = 'Eliminada' WHERE id = ?", [id]);
  if (futuras.length) await pool.query("UPDATE reservas_clases SET estado = 'Cancelada', cancelado_en = NOW() WHERE id IN (?)", [futuras.map(f => f.id)]);
  for (const f of futuras) correo(f, `Se canceló la clase ${c.nombre}`, `La clase <strong>${esc(c.nombre)}</strong> del ${fechaTexto(String(f.fecha).slice(0, 10))} ya no se dictará. Disculpa las molestias.`);
  avisar(['clases', 'cuentas']);
  return { clase: c.nombre, reservas_canceladas: futuras.length };
}

// ---------- Sesiones (fechas concretas de los próximos días) ----------
// desde: primer día a mostrar (el panel avanza semana a semana); la clienta siempre ve desde hoy
async function sesiones({ dias = DIAS_RESERVA, clienteId = null, desde = null } = {}) {
  const hoy = fechaLocal();
  const inicio = desde && FECHA.test(String(desde)) && !clienteId ? String(desde) : hoy;
  const hasta = sumarDias(inicio, dias - 1);
  const [clases] = await pool.query(
    `SELECT c.id, c.nombre, c.descripcion, c.dia_semana, DATE_FORMAT(c.fecha, '%Y-%m-%d') AS fecha_unica, TIME_FORMAT(c.hora_inicio, '%H:%i') AS hora, c.duracion_min, c.cupos,
            e.nombre AS entrenadora, s.nombre AS sede
     FROM clases c LEFT JOIN entrenadoras e ON e.id = c.entrenadora_id LEFT JOIN sedes s ON s.id = c.sede_id
     WHERE c.estado = 'Activa'`);
  const [conteos] = await pool.query(
    `SELECT clase_id, DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha, SUM(estado = 'Reservada') AS reservadas, SUM(estado = 'En espera') AS espera
     FROM reservas_clases WHERE fecha BETWEEN ? AND ? AND estado <> 'Cancelada' GROUP BY clase_id, fecha`, [inicio, hasta]);
  let mias = [];
  if (clienteId) {
    [mias] = await pool.query(
      `SELECT id, clase_id, DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha, estado,
              (SELECT COUNT(*) FROM reservas_clases e WHERE e.clase_id = r.clase_id AND e.fecha = r.fecha AND e.estado = 'En espera' AND e.id <= r.id) AS puesto
       FROM reservas_clases r WHERE cliente_id = ? AND fecha BETWEEN ? AND ? AND estado <> 'Cancelada'`, [clienteId, inicio, hasta]);
  }
  const momento = ahora();
  const lista = [];
  for (let i = 0; i < dias; i++) {
    const fecha = sumarDias(inicio, i);
    const dia = diaSemana(fecha);
    // Semanales de ese día de la semana y las de un solo día con esa fecha
    for (const c of clases.filter(x => (x.fecha_unica ? x.fecha_unica === fecha : x.dia_semana === dia))) {
      // Se muestra hasta que TERMINA: quien reservó y llega tarde sigue viendo su clase y cuánto falta
      const fin = horaFin(c.hora, c.duracion_min);
      const termina = `${aMinutos(c.hora) + Number(c.duracion_min) >= 1440 ? sumarDias(fecha, 1) : fecha} ${fin}:00`;
      if (termina <= momento) continue; // ya terminó
      const enCurso = `${fecha} ${c.hora}:00` <= momento;
      const n = conteos.find(x => x.clase_id === c.id && x.fecha === fecha) || { reservadas: 0, espera: 0 };
      const mia = mias.find(x => x.clase_id === c.id && x.fecha === fecha);
      if (enCurso && clienteId && !(mia && mia.estado === 'Reservada')) continue; // empezada: ya no se puede reservar
      lista.push({
        clase_id: c.id, nombre: c.nombre, descripcion: c.descripcion, entrenadora: c.entrenadora, sede: c.sede,
        fecha, dia: DIAS[dia], hora: c.hora, hora_fin: fin, duracion_min: c.duracion_min, cupos: c.cupos, unica: !!c.fecha_unica, en_curso: enCurso,
        reservadas: Number(n.reservadas), en_espera: Number(n.espera), disponibles: Math.max(0, c.cupos - Number(n.reservadas)),
        ...(clienteId ? { mi_reserva: mia ? { id: mia.id, estado: mia.estado, puesto: mia.estado === 'En espera' ? Number(mia.puesto) : null } : null } : {})
      });
    }
  }
  return lista.sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
}

// ---------- Reservas (Mi cuenta) ----------
async function reservar(clienteId, { clase_id, fecha }) {
  fecha = String(fecha || '');
  if (!FECHA.test(fecha)) throw new AppError('Fecha inválida.');
  const hoy = fechaLocal();
  if (fecha < hoy || fecha > sumarDias(hoy, DIAS_RESERVA - 1)) throw new AppError(`Solo puedes reservar clases de los próximos ${DIAS_RESERVA} días.`);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[c]] = await conn.query("SELECT id, nombre, dia_semana, DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha_unica, TIME_FORMAT(hora_inicio, '%H:%i') AS hora, duracion_min, cupos FROM clases WHERE id = ? AND estado = 'Activa' FOR UPDATE", [clase_id]);
    if (!c) throw new AppError('Esa clase no está disponible.', 404);
    if (c.fecha_unica ? c.fecha_unica !== fecha : diaSemana(fecha) !== c.dia_semana) throw new AppError('Esa clase no se dicta ese día.');
    if (`${fecha} ${c.hora}:00` <= ahora()) throw new AppError('Esa clase ya empezó.');
    // Membresía vigente ese día y sin congelar
    const [[m]] = await conn.query(
      `SELECT cm.id FROM clientes_membresias cm WHERE cm.cliente_id = ? AND cm.estado = 'Activa' AND ? BETWEEN cm.fecha_inicio AND cm.fecha_vencimiento
         AND NOT EXISTS (SELECT 1 FROM congelamientos g WHERE g.membresia_id = cm.id AND g.estado = 'Activo' AND ? BETWEEN g.desde AND g.hasta) LIMIT 1`,
      [clienteId, fecha, fecha]);
    if (!m) throw new AppError('Necesitas una membresía vigente (sin congelar) ese día para reservar. Puedes renovarla en Membresías.', 403);
    const [[ya]] = await conn.query('SELECT id, estado FROM reservas_clases WHERE clase_id = ? AND cliente_id = ? AND fecha = ?', [c.id, clienteId, fecha]);
    if (ya && ya.estado !== 'Cancelada') throw new AppError(ya.estado === 'En espera' ? 'Ya estás en la lista de espera de esa clase.' : 'Ya tienes una reserva en esa clase.');
    // No puede estar en dos clases a la vez: reservar varias a la misma hora acaparaba cupos de otras socias
    const [[cruce]] = await conn.query(
      `SELECT cl.nombre, TIME_FORMAT(cl.hora_inicio, '%H:%i') AS hora FROM reservas_clases r JOIN clases cl ON cl.id = r.clase_id
        WHERE r.cliente_id = ? AND r.fecha = ? AND r.estado IN ('Reservada', 'En espera') AND cl.id <> ?
          AND cl.hora_inicio < ADDTIME(?, SEC_TO_TIME(? * 60)) AND ADDTIME(cl.hora_inicio, SEC_TO_TIME(cl.duracion_min * 60)) > ? LIMIT 1`,
      [clienteId, fecha, c.id, `${c.hora}:00`, Number(c.duracion_min) || 60, `${c.hora}:00`]);
    if (cruce) throw new AppError(`Ese día ya tienes ${cruce.nombre} a las ${cruce.hora}, que se cruza con esta clase. Cancela esa reserva si prefieres esta.`, 409);
    const [[{ ocupados }]] = await conn.query("SELECT COUNT(*) AS ocupados FROM reservas_clases WHERE clase_id = ? AND fecha = ? AND estado = 'Reservada'", [c.id, fecha]);
    const estado = Number(ocupados) < c.cupos ? 'Reservada' : 'En espera';
    let id;
    if (ya) { // la había cancelado: vuelve al final de la cola
      await conn.query("UPDATE reservas_clases SET estado = ?, creado_en = NOW(), cancelado_en = NULL WHERE id = ?", [estado, ya.id]);
      id = ya.id;
    } else {
      const [r] = await conn.query('INSERT INTO reservas_clases (clase_id, cliente_id, fecha, estado) VALUES (?, ?, ?, ?)', [c.id, clienteId, fecha, estado]);
      id = r.insertId;
    }
    await conn.commit();
    avisar(['clases', 'cuentas']);
    return { id, estado, clase: c.nombre, fecha, hora: c.hora };
  } catch (e) {
    await conn.rollback();
    if (e.code === 'ER_DUP_ENTRY') throw new AppError('Ya tienes una reserva en esa clase.');
    throw e;
  } finally { conn.release(); }
}

async function cancelar(clienteId, reservaId) {
  const conn = await pool.getConnection();
  let ascendida = null, r;
  try {
    await conn.beginTransaction();
    [[r]] = await conn.query(
      `SELECT r.id, r.clase_id, DATE_FORMAT(r.fecha, '%Y-%m-%d') AS fecha, r.estado, c.nombre, TIME_FORMAT(c.hora_inicio, '%H:%i') AS hora
       FROM reservas_clases r JOIN clases c ON c.id = r.clase_id WHERE r.id = ? AND r.cliente_id = ? FOR UPDATE`, [reservaId, clienteId]);
    if (!r || r.estado === 'Cancelada') throw new AppError('Reserva no encontrada.', 404);
    if (`${r.fecha} ${r.hora}:00` <= ahora()) throw new AppError('La clase ya empezó: ya no se puede cancelar.');
    await conn.query("UPDATE reservas_clases SET estado = 'Cancelada', cancelado_en = NOW() WHERE id = ?", [r.id]);
    // Liberó un cupo: sube la primera de la lista de espera
    if (r.estado === 'Reservada') {
      const [[siguiente]] = await conn.query(
        // (se salta a quien se dio de baja o ya no tiene membresía vigente ese día)
        `SELECT r.id, r.cliente_id FROM reservas_clases r JOIN clientes cl ON cl.id = r.cliente_id
          WHERE r.clase_id = ? AND r.fecha = ? AND r.estado = 'En espera' AND cl.estado = 'Activo'
            AND EXISTS (SELECT 1 FROM clientes_membresias m WHERE m.cliente_id = r.cliente_id AND m.estado = 'Activa' AND ? BETWEEN m.fecha_inicio AND m.fecha_vencimiento)
          ORDER BY r.creado_en, r.id LIMIT 1 FOR UPDATE`, [r.clase_id, r.fecha, r.fecha]);
      if (siguiente) {
        await conn.query("UPDATE reservas_clases SET estado = 'Reservada' WHERE id = ?", [siguiente.id]);
        ascendida = siguiente;
      }
    }
    await conn.commit();
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally { conn.release(); }
  if (ascendida) {
    const [[cl]] = await pool.query('SELECT nombre, correo, apoderado_correo FROM clientes WHERE id = ?', [ascendida.cliente_id]);
    if (cl) correo(cl, `¡Tienes cupo en ${r.nombre}!`, `Se liberó un cupo y tu reserva en <strong>${esc(r.nombre)}</strong> del ${fechaTexto(r.fecha)} a las ${r.hora} quedó <strong>confirmada</strong>. Si ya no puedes asistir, cancélala en Mi cuenta para dejar el cupo a otra persona.`);
  }
  avisar(['clases', 'cuentas']);
  return { cancelada: true, ascendio: !!ascendida };
}

// Reservas de una sesión (panel: lista para recepción)
async function reservasDeSesion(claseId, fecha) {
  if (!FECHA.test(String(fecha || ''))) throw new AppError('Fecha inválida.');
  const [filas] = await pool.query(
    `SELECT r.id, r.estado, r.creado_en, cl.nombre, cl.documento, cl.telefono
     FROM reservas_clases r JOIN clientes cl ON cl.id = r.cliente_id
     WHERE r.clase_id = ? AND r.fecha = ? AND r.estado <> 'Cancelada' ORDER BY r.estado = 'En espera', r.creado_en, r.id`, [claseId, fecha]);
  return filas;
}

// ---------- Correos ----------
const esc = (t) => require('../utils/html').escaparHtml(t);
const fechaTexto = (f) => { const [a, m, d] = f.split('-').map(Number); return new Date(a, m - 1, d).toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' }); };
// Aviso a la clienta: notificación en la app (si la tiene) y correo
function correo(cl, asunto, texto) {
  if (cl.cliente_id) require('./pushService').aClientes([cl.cliente_id], { titulo: asunto, cuerpo: texto.replace(/<[^>]+>/g, ''), datos: { pestana: 'clases' } });
  const destino = cl.correo || cl.apoderado_correo;
  if (!destino) return;
  emailService.enviar({ to: destino, subject: `${asunto} · ${marca()}`, html: emailService.plantilla(asunto, `<p>Hola, ${esc(String(cl.nombre).split(' ')[0])}:</p><p>${texto}</p>`) })
    .catch(e => console.error('[clases] correo:', e.message));
}

// Clienta dada de baja: se cancelan sus reservas que todavía no empiezan (cada una libera su cupo como si la
// cancelara ella, así sube la siguiente de la lista de espera). Devuelve cuántas se cancelaron.
async function cancelarReservasFuturas(clienteId) {
  const [filas] = await pool.query(
    `SELECT r.id FROM reservas_clases r JOIN clases c ON c.id = r.clase_id
      WHERE r.cliente_id = ? AND r.estado IN ('Reservada', 'En espera') AND CONCAT(r.fecha, ' ', c.hora_inicio) > ?`, [clienteId, ahora()]);
  let n = 0;
  for (const f of filas) {
    try { await cancelar(clienteId, f.id); n++; } catch (e) { /* empezó justo ahora o ya estaba cancelada */ }
  }
  return n;
}

module.exports = { DIAS, DIAS_RESERVA, fechaTexto, horaFin, listar, crear, actualizar, eliminar, sesiones, reservar, cancelar, reservasDeSesion, cancelarReservasFuturas };
