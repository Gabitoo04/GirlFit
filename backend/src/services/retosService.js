// =============================================
// GIRL FIT - Rachas y retos con premios
// =============================================
// La asistencia ya se cuenta sola (rostro, huella o registro manual). Sobre eso:
//   - Racha: semanas seguidas (lunes a domingo) en que vino al menos N días (N lo elige el panel; 3 por defecto).
//     Descansar entre días no la rompe; faltar una semana entera, sí. La semana en curso no la rompe mientras no
//     termine, y las semanas con la membresía congelada no cuentan ni la cortan.
//   - Retos (los arma el panel en Comunidad): N visitas en el mes, racha de N semanas o N visitas en total. Al cumplir
//     uno, la socia gana un cupón con código que ve en la app y que recepción canjea una sola vez.
// Se revisan al registrar cada asistencia (asistenciaService) y al abrir la app.
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const { fechaLocal, sumarDias } = require('../utils/constantes');

const TIPOS = { visitas_mes: 'Visitas en el mes', racha_semanas: 'Racha de semanas', visitas_total: 'Visitas en total' };
const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const codigoAzar = () => 'GF' + Array.from({ length: 6 }, () => LETRAS[require('crypto').randomInt(LETRAS.length)]).join('');

function config() {
  const c = require('./configWebService').leer();
  return { visitas_semana: Number.isInteger(c.racha_visitas_semana) ? c.racha_visitas_semana : 3 };
}
function guardarConfig(d = {}) {
  const { entero } = require('../utils/validar');
  require('./configWebService').guardarAjustes({ racha_visitas_semana: entero(d.visitas_semana, { campo: 'Las visitas por semana', min: 1, max: 7 }) });
  return config();
}

// Lunes de la semana de una fecha AAAA-MM-DD
function lunesDe(f) {
  const [a, m, d] = f.split('-').map(Number);
  const dia = new Date(a, m - 1, d).getDay(); // 0 = domingo
  return sumarDias(f, -((dia + 6) % 7));
}

// Días distintos con ingreso, semanas congeladas y la racha actual / la mejor
async function rachaDe(clienteId) {
  const { visitas_semana: meta } = config();
  const [dias] = await pool.query(
    `SELECT DISTINCT DATE_FORMAT(fecha_hora, '%Y-%m-%d') AS dia FROM asistencias
      WHERE cliente_id = ? AND estado = 'Ingreso Exitoso' AND fecha_hora >= CURDATE() - INTERVAL 2 YEAR ORDER BY dia`, [clienteId]);
  const [congelados] = await pool.query(
    `SELECT DATE_FORMAT(g.desde, '%Y-%m-%d') AS desde, DATE_FORMAT(g.hasta, '%Y-%m-%d') AS hasta FROM congelamientos g
       JOIN clientes_membresias m ON m.id = g.membresia_id WHERE m.cliente_id = ? AND g.estado <> 'Anulado'`, [clienteId]).catch(() => [[]]);
  const porSemana = new Map();
  dias.forEach(({ dia }) => { const l = lunesDe(dia); porSemana.set(l, (porSemana.get(l) || 0) + 1); });
  const hoy = fechaLocal();
  const estaSemana = lunesDe(hoy);
  // Semana congelada: el congelamiento cubre 4 días o más de esa semana
  const congelada = (lunes) => congelados.some(g => {
    const ini = g.desde > lunes ? g.desde : lunes;
    const fin = g.hasta < sumarDias(lunes, 6) ? g.hasta : sumarDias(lunes, 6);
    return fin >= ini && (Date.parse(fin) - Date.parse(ini)) / 86400000 + 1 >= 4;
  });
  // Racha actual: desde esta semana hacia atrás
  let actual = 0;
  let lunes = estaSemana;
  if ((porSemana.get(lunes) || 0) >= meta) actual = 1; // la semana en curso ya cumplió
  lunes = sumarDias(lunes, -7);
  const primera = dias.length ? lunesDe(dias[0].dia) : estaSemana;
  while (lunes >= primera) {
    if ((porSemana.get(lunes) || 0) >= meta) actual++;
    else if (!congelada(lunes)) break;
    lunes = sumarDias(lunes, -7);
  }
  // Mejor racha de su historia (inicio de la racha actual: para que cada racha nueva pueda ganar su premio otra vez)
  let mejor = 0, seguidas = 0;
  for (let l = primera; l <= estaSemana; l = sumarDias(l, 7)) {
    if ((porSemana.get(l) || 0) >= meta) { seguidas++; mejor = Math.max(mejor, seguidas); } else if (l !== estaSemana && !congelada(l)) seguidas = 0;
  }
  const inicioActual = actual ? sumarDias(estaSemana, -7 * (actual - ((porSemana.get(estaSemana) || 0) >= meta ? 1 : 0))) : null;
  return {
    semanas: actual, mejor, meta_semana: meta, esta_semana: porSemana.get(estaSemana) || 0, inicio: inicioActual,
    total: dias.length, mes: dias.filter(d => d.dia.slice(0, 7) === hoy.slice(0, 7)).length
  };
}

async function retosActivos() {
  const [filas] = await pool.query("SELECT id, nombre, tipo, meta, premio, dias_canje FROM retos WHERE estado = 'Activo' ORDER BY tipo, meta");
  return filas;
}

// Progreso de cada reto activo y los premios que acaba de ganar (crea sus cupones)
async function evaluar(clienteId) {
  const [retos, racha] = await Promise.all([retosActivos(), rachaDe(clienteId)]);
  const hoy = fechaLocal();
  const nuevos = [];
  const progreso = [];
  for (const r of retos) {
    const valor = r.tipo === 'visitas_mes' ? racha.mes : r.tipo === 'racha_semanas' ? racha.semanas : racha.total;
    // El mismo reto se gana una vez por mes (visitas del mes), por racha (racha) o una sola vez (total)
    const periodo = r.tipo === 'visitas_mes' ? hoy.slice(0, 7) : r.tipo === 'racha_semanas' ? `racha-${racha.inicio || ''}` : 'total';
    progreso.push({ id: r.id, nombre: r.nombre, tipo: r.tipo, meta: r.meta, premio: r.premio, valor: Math.min(valor, r.meta), cumplido: valor >= r.meta });
    if (valor < r.meta || (r.tipo === 'racha_semanas' && !racha.inicio)) continue;
    for (let i = 0; i < 5; i++) {
      try {
        const [res] = await pool.query(
          'INSERT IGNORE INTO premios_ganados (cliente_id, reto_id, periodo, codigo, premio, vence) VALUES (?, ?, ?, ?, ?, ?)',
          [clienteId, r.id, periodo, codigoAzar(), r.premio, sumarDias(hoy, r.dias_canje || 30)]);
        if (res.affectedRows) nuevos.push({ reto: r.nombre, premio: r.premio });
        break;
      } catch (e) { if (e.code !== 'ER_DUP_ENTRY') throw e; } // código repetido (muy raro): otro al azar
    }
  }
  if (nuevos.length) require('../sockets/web').avisarWeb(['cuentas', 'comunidad']);
  return { racha, progreso, nuevos };
}

// Lo que ve la socia en la app: racha, retos con su avance y sus cupones
async function deClienta(clienteId) {
  const { racha, progreso } = await evaluar(clienteId);
  const [cupones] = await pool.query(
    `SELECT g.codigo, g.premio, r.nombre AS reto, g.estado, DATE_FORMAT(g.ganado_en, '%Y-%m-%d') AS ganado, DATE_FORMAT(g.vence, '%Y-%m-%d') AS vence,
            DATE_FORMAT(g.canjeado_en, '%Y-%m-%d') AS canjeado
       FROM premios_ganados g JOIN retos r ON r.id = g.reto_id WHERE g.cliente_id = ? AND g.estado <> 'Anulado' ORDER BY g.id DESC LIMIT 30`, [clienteId]);
  const hoy = fechaLocal();
  return { racha, retos: progreso, cupones: cupones.map(c => ({ ...c, vencido: c.estado === 'Disponible' && c.vence && c.vence < hoy })) };
}

// ---------- Panel ----------
function limpiar(d = {}) {
  const validar = require('../utils/validar');
  if (!TIPOS[d.tipo]) throw new AppError('Elige el tipo de reto.');
  return {
    nombre: validar.textoLibre(d.nombre, { campo: 'El nombre del reto', obligatorio: true, max: 100, real: true, min: 3 }),
    tipo: d.tipo,
    meta: validar.entero(d.meta, { campo: 'La meta', min: 1, max: d.tipo === 'visitas_mes' ? 31 : d.tipo === 'racha_semanas' ? 52 : 1000 }),
    premio: validar.textoLibre(d.premio, { campo: 'El premio', obligatorio: true, max: 150, real: true, min: 3 }),
    dias_canje: validar.entero(d.dias_canje, { campo: 'Los días para canjear', min: 1, max: 365, porDefecto: 30 }),
    estado: d.estado === 'Inactivo' ? 'Inactivo' : 'Activo'
  };
}
async function listarRetos() {
  const [filas] = await pool.query(
    `SELECT r.*, DATE_FORMAT(r.creado_en, '%Y-%m-%d') AS creado,
            (SELECT COUNT(*) FROM premios_ganados g WHERE g.reto_id = r.id AND g.estado <> 'Anulado') AS ganados,
            (SELECT COUNT(*) FROM premios_ganados g WHERE g.reto_id = r.id AND g.estado = 'Canjeado') AS canjeados
       FROM retos r WHERE r.estado <> 'Eliminado' ORDER BY r.estado = 'Activo' DESC, r.tipo, r.meta`);
  return filas.map(f => ({ ...f, ganados: Number(f.ganados), canjeados: Number(f.canjeados) }));
}
async function guardarReto(datos, id = null) {
  const r = limpiar(datos);
  if (id) {
    const [res] = await pool.query("UPDATE retos SET nombre = ?, tipo = ?, meta = ?, premio = ?, dias_canje = ?, estado = ? WHERE id = ? AND estado <> 'Eliminado'",
      [r.nombre, r.tipo, r.meta, r.premio, r.dias_canje, r.estado, id]);
    if (!res.affectedRows) throw new AppError('No encontramos ese reto.', 404);
  } else {
    const [res] = await pool.query('INSERT INTO retos (nombre, tipo, meta, premio, dias_canje, estado) VALUES (?, ?, ?, ?, ?, ?)', [r.nombre, r.tipo, r.meta, r.premio, r.dias_canje, r.estado]);
    id = res.insertId;
  }
  return (await listarRetos()).find(x => x.id === Number(id));
}
async function estadoReto(id, estado) {
  if (!['Activo', 'Inactivo', 'Eliminado'].includes(estado)) throw new AppError('Estado inválido.');
  const [[r]] = await pool.query("SELECT id, nombre FROM retos WHERE id = ? AND estado <> 'Eliminado'", [Number(id) || 0]);
  if (!r) throw new AppError('No encontramos ese reto.', 404);
  await pool.query('UPDATE retos SET estado = ? WHERE id = ?', [estado, r.id]);
  return r;
}

// Premios ganados (para canjear en recepción): disponibles primero
async function premios({ estado = '' } = {}) {
  const filtro = ['Disponible', 'Canjeado'].includes(estado) ? 'AND g.estado = ?' : "AND g.estado <> 'Anulado'";
  const [filas] = await pool.query(
    `SELECT g.id, g.codigo, g.premio, g.estado, r.nombre AS reto, c.id AS cliente_id, c.nombre AS cliente, c.documento,
            DATE_FORMAT(g.ganado_en, '%Y-%m-%d %H:%i') AS ganado, DATE_FORMAT(g.vence, '%Y-%m-%d') AS vence,
            DATE_FORMAT(g.canjeado_en, '%Y-%m-%d %H:%i') AS canjeado, u.nombre AS canjeado_por
       FROM premios_ganados g JOIN retos r ON r.id = g.reto_id JOIN clientes c ON c.id = g.cliente_id LEFT JOIN usuarios u ON u.id = g.canjeado_por
      WHERE 1 = 1 ${filtro} ORDER BY g.estado = 'Disponible' DESC, g.id DESC LIMIT 300`, filtro.includes('?') ? [estado] : []);
  const hoy = fechaLocal();
  return filas.map(f => ({ ...f, vencido: f.estado === 'Disponible' && f.vence && f.vence < hoy }));
}

// Recepción entrega el premio: el código vale una sola vez y no vencido
async function canjear(codigo, usuarioId) {
  const limpio = String(codigo || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (limpio.length < 6) throw new AppError('Escribe el código del cupón (está en la app de la socia).');
  const [[g]] = await pool.query(
    `SELECT g.id, g.estado, g.premio, DATE_FORMAT(g.vence, '%Y-%m-%d') AS vence, DATE_FORMAT(g.canjeado_en, '%d/%m/%Y %H:%i') AS canjeado, c.nombre AS cliente
       FROM premios_ganados g JOIN clientes c ON c.id = g.cliente_id WHERE g.codigo = ?`, [limpio]);
  if (!g) throw new AppError('Ese código no existe. Revísalo en la app de la socia.', 404);
  if (g.estado === 'Canjeado') throw new AppError(`Ese cupón ya se canjeó el ${g.canjeado}.`, 409);
  if (g.estado !== 'Disponible') throw new AppError('Ese cupón ya no es válido.', 409);
  if (g.vence && g.vence < fechaLocal()) throw new AppError(`Ese cupón venció el ${g.vence.split('-').reverse().join('/')}.`, 409);
  const [r] = await pool.query("UPDATE premios_ganados SET estado = 'Canjeado', canjeado_en = NOW(), canjeado_por = ? WHERE id = ? AND estado = 'Disponible'", [usuarioId || null, g.id]);
  if (!r.affectedRows) throw new AppError('Ese cupón ya se canjeó.', 409);
  require('../sockets/web').avisarWeb(['cuentas', 'comunidad']);
  return { premio: g.premio, cliente: g.cliente };
}

// Ranking del mes (para el panel): quiénes más vinieron este mes
async function ranking() {
  const [filas] = await pool.query(
    `SELECT c.id, c.nombre, COUNT(DISTINCT DATE(a.fecha_hora)) AS visitas FROM asistencias a JOIN clientes c ON c.id = a.cliente_id
      WHERE a.estado = 'Ingreso Exitoso' AND a.fecha_hora >= DATE_FORMAT(CURDATE(), '%Y-%m-01') GROUP BY c.id ORDER BY visitas DESC, c.nombre LIMIT 10`);
  return filas.map(f => ({ ...f, visitas: Number(f.visitas) }));
}

module.exports = { TIPOS, config, guardarConfig, rachaDe, evaluar, deClienta, listarRetos, guardarReto, estadoReto, premios, canjear, ranking, lunesDe };
