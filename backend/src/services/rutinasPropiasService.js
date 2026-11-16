// =============================================
// GIRL FIT - Rutinas propias de las socias (app y Mi cuenta)
// =============================================
// Cada socia arma sus rutinas para sí misma: desde cero (con el catálogo de ejercicios) o copiando una plantilla
// del gimnasio. Van aparte de la rutina que asigna la entrenadora, que sigue siendo la oficial.
// Formato de los ejercicios (el mismo del armador del panel): [{ diaSemana: 1..7, musculos: [{ nombre, ejercicios: [...] }] }]
const path = require('path');
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const validar = require('../utils/validar');

const MAX_RUTINAS = 10;         // activas por socia
const MAX_GRUPOS_POR_DIA = 12;
const MAX_EJERCICIOS_POR_GRUPO = 15;
const DIAS = { 1: 'Lunes', 2: 'Martes', 3: 'Miércoles', 4: 'Jueves', 5: 'Viernes', 6: 'Sábado', 7: 'Domingo' };

const avisar = () => require('../sockets/web').avisarWeb(['cuentas']);

// Catálogo de ejercicios (el mismo del armador) con la foto de los que tienen guía; los que tienen foto van primero
let catalogo = null;
function catalogoEjercicios() {
  if (catalogo) return catalogo;
  const lista = require(path.join(__dirname, '../../../frontend/compartido/js/data/ejercicios.json'));
  const fotos = require('./guiaEjerciciosService').fotos();
  catalogo = lista
    .map(e => ({ nombre: e.nombre, musculo: e.musculo, equipo: e.equipo || null, foto: fotos[e.nombre] ? fotos[e.nombre].foto : null }))
    .sort((a, b) => (!!b.foto - !!a.foto) || a.nombre.localeCompare(b.nombre, 'es'));
  return catalogo;
}

// Días con el nombre para mostrar (Lunes...), en orden
function conNombres(dias) {
  return [...dias].sort((a, b) => a.diaSemana - b.diaSemana)
    .map(d => ({ diaSemana: d.diaSemana, dia: DIAS[d.diaSemana] || 'Día', musculos: (d.musculos || []).map(m => ({ nombre: m.nombre, ejercicios: m.ejercicios || [] })) }));
}
const leer = (texto) => { try { const d = JSON.parse(texto || ''); return Array.isArray(d) ? d : null; } catch (e) { return null; } };

// Revisa y limpia lo que manda la app: días del 1 al 7 sin repetir, cada uno con al menos un ejercicio
function limpiarDias(dias) {
  if (!Array.isArray(dias) || !dias.length) throw new AppError('Agrega al menos un día con ejercicios.');
  if (dias.length > 7) throw new AppError('Una rutina tiene como máximo 7 días.');
  const vistos = new Set();
  return dias.map(d => {
    const n = Number(d && d.diaSemana);
    if (!Number.isInteger(n) || n < 1 || n > 7) throw new AppError('Día de la semana inválido.');
    if (vistos.has(n)) throw new AppError(`El ${DIAS[n]} está repetido.`);
    vistos.add(n);
    const grupos = Array.isArray(d.musculos) ? d.musculos : [];
    if (grupos.length > MAX_GRUPOS_POR_DIA) throw new AppError(`El ${DIAS[n]} tiene demasiados grupos de músculos.`);
    const musculos = grupos.map(m => {
      const nombre = validar.textoLibre(m && m.nombre, { campo: 'El grupo muscular', obligatorio: true, max: 40 });
      const lista = Array.isArray(m.ejercicios) ? m.ejercicios : [];
      if (lista.length > MAX_EJERCICIOS_POR_GRUPO) throw new AppError(`${nombre} del ${DIAS[n]} tiene demasiados ejercicios.`);
      const ejercicios = lista.map(e => validar.textoLibre(e, { campo: 'El ejercicio', obligatorio: true, max: 80 }));
      return { nombre, ejercicios };
    }).filter(m => m.ejercicios.length);
    if (!musculos.length) throw new AppError(`El ${DIAS[n]} no tiene ejercicios: agrégale alguno o quita el día.`);
    return { diaSemana: n, musculos };
  }).sort((a, b) => a.diaSemana - b.diaSemana);
}

function limpiar(data) {
  const nombre = validar.textoLibre(data.nombre, { campo: 'El nombre de la rutina', obligatorio: true, max: 60 });
  if (nombre.length < 2) throw new AppError('Ponle un nombre a tu rutina.');
  return { nombre, dias: limpiarDias(data.dias) };
}

// Plantillas del gimnasio (rutinas activas armadas por días): punto de partida para la socia
async function plantillas() {
  const [filas] = await pool.query("SELECT id, nombre, dias_semana, grupos_musculares, ejercicios FROM rutinas WHERE estado = 'Activa' ORDER BY nombre");
  return filas.map(r => ({ r, dias: leer(r.ejercicios) })).filter(x => x.dias && x.dias.length)
    .map(({ r, dias }) => ({ id: r.id, nombre: r.nombre, enfoque: r.grupos_musculares, dias: conNombres(dias) }));
}

async function listar(clienteId) {
  const [filas] = await pool.query(
    "SELECT id, nombre, ejercicios, plantilla_id, DATE_FORMAT(actualizado_en, '%Y-%m-%d') AS actualizado FROM rutinas_propias WHERE cliente_id = ? AND estado = 'Activa' ORDER BY actualizado_en DESC, id DESC",
    [clienteId]);
  return filas.map(r => ({ id: r.id, nombre: r.nombre, plantilla_id: r.plantilla_id, actualizado: r.actualizado, dias: conNombres(leer(r.ejercicios) || []) }));
}

async function crear(clienteId, data) {
  const { nombre, dias } = limpiar(data);
  let plantillaId = data.plantilla_id ? Number(data.plantilla_id) : null;
  if (plantillaId) {
    const [[p]] = await pool.query("SELECT id FROM rutinas WHERE id = ? AND estado = 'Activa'", [plantillaId]);
    if (!p) plantillaId = null; // la plantilla ya no está: la rutina igual se guarda
  }
  // Contar y crear bajo un candado: dos toques seguidos no pasan el tope
  const id = await require('../utils/candado').conCandado(`rutinas-propias:${clienteId}`, async () => {
    const [[{ n }]] = await pool.query("SELECT COUNT(*) AS n FROM rutinas_propias WHERE cliente_id = ? AND estado = 'Activa'", [clienteId]);
    if (n >= MAX_RUTINAS) throw new AppError(`Puedes tener hasta ${MAX_RUTINAS} rutinas. Elimina alguna que ya no uses.`);
    const [r] = await pool.query('INSERT INTO rutinas_propias (cliente_id, nombre, ejercicios, plantilla_id) VALUES (?, ?, ?, ?)',
      [clienteId, nombre, JSON.stringify(dias), plantillaId]);
    return r.insertId;
  });
  avisar();
  return { id, nombre };
}

async function propia(clienteId, id) {
  const [[r]] = await pool.query("SELECT id FROM rutinas_propias WHERE id = ? AND cliente_id = ? AND estado = 'Activa'", [Number(id) || 0, clienteId]);
  if (!r) throw new AppError('No encontramos esa rutina en tu cuenta.', 404);
  return r;
}

async function guardar(clienteId, id, data) {
  await propia(clienteId, id);
  const { nombre, dias } = limpiar(data);
  await pool.query('UPDATE rutinas_propias SET nombre = ?, ejercicios = ? WHERE id = ?', [nombre, JSON.stringify(dias), Number(id)]);
  avisar();
  return { id: Number(id), nombre };
}

// Borrado lógico: deja de verse, pero queda guardada
async function eliminar(clienteId, id) {
  await propia(clienteId, id);
  await pool.query("UPDATE rutinas_propias SET estado = 'Eliminada' WHERE id = ?", [Number(id)]);
  avisar();
  return { ok: true };
}

module.exports = { catalogoEjercicios, plantillas, listar, crear, guardar, eliminar, MAX_RUTINAS };
