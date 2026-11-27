// =============================================
// GIRL FIT - Catálogo de planes (tabla membresias)
// =============================================
const { Membresia } = require('../models');
const { AppError, soloCampos } = require('../utils/errores');
const { conPrecioVigente, validarOferta } = require('../utils/constantes');
const { monto, entero, nombreCosa } = require('../utils/validar');
const { diferencias } = require('./bitacoraService');

const CAMPOS = ['nombre', 'precio', 'precio_oferta', 'oferta_hasta', 'duracion_dias', 'dias_congelamiento', 'beneficios', 'en_web', 'recomendada', 'estado'];

function validar(datos, esNuevo, precioActual, hastaActual = null) {
  validarOferta(datos, precioActual, AppError, hastaActual);
  if (esNuevo || datos.nombre !== undefined) datos.nombre = nombreCosa(datos.nombre, { campo: 'El nombre de la membresía', max: 100 });
  if (datos.precio !== undefined || esNuevo) datos.precio = monto(datos.precio, { campo: 'El precio de la membresía', max: 100000 });
  if (datos.duracion_dias !== undefined || esNuevo) datos.duracion_dias = entero(datos.duracion_dias, { campo: 'La duración (días)', min: 1, max: 3650 });
  if (datos.dias_congelamiento !== undefined || esNuevo) datos.dias_congelamiento = entero(datos.dias_congelamiento, { campo: 'Los días de congelamiento', min: 0, max: 30, porDefecto: 0 });
  if (datos.estado !== undefined && !['Activo', 'Inactivo'].includes(datos.estado)) throw new AppError('Estado inválido.');
  for (const k of ['en_web', 'recomendada']) {
    if (datos[k] !== undefined && typeof datos[k] !== 'boolean') throw new AppError(k === 'en_web' ? 'Indica si se vende en la web.' : 'Indica si es la recomendada.');
  }
  if (datos.recomendada && datos.en_web === false) throw new AppError('La recomendada debe verse en la web: activa "Mostrar en la web y la app" o quita la recomendación.');
}

// Solo una recomendada: al marcar una, las demás dejan de serlo
async function unicaRecomendada(id) {
  await Membresia.update({ recomendada: false }, { where: { recomendada: true } });
  await Membresia.update({ recomendada: true }, { where: { id } });
}

async function buscar(id) {
  const plan = await Membresia.findByPk(id);
  if (!plan || plan.estado === 'Eliminado') throw new AppError('Membresía no encontrada.', 404);
  return plan;
}

// Planes activos e inactivos, con el precio que se cobra hoy (oferta vigente) y cuántas socias lo tienen vigente
// (la membresía de cada socia guarda el nombre del plan en "tipo")
async function listar() {
  const planes = await Membresia.findAll({ where: { estado: ['Activo', 'Inactivo'] } });
  const { pool } = require('../config/db');
  const [conteo] = await pool.query(
    "SELECT tipo, COUNT(DISTINCT cliente_id) AS n FROM clientes_membresias WHERE estado = 'Activa' AND fecha_vencimiento >= CURDATE() GROUP BY tipo");
  const porNombre = new Map(conteo.map(c => [String(c.tipo).toLowerCase(), Number(c.n)]));
  return planes.map(p => ({ ...conPrecioVigente(p.toJSON()), socias_activas: porNombre.get(String(p.nombre).toLowerCase()) || 0 }));
}

async function crear(data) {
  const datos = soloCampos(data, CAMPOS);
  validar(datos, true);
  // Mismo nombre que una eliminada: se reutiliza (borrado lógico, sin duplicar); con una viva, se avisa
  const reutilizar = require('../utils/reutilizar');
  await reutilizar.exigirNombreLibre('membresias', datos.nombre, { que: 'una membresía llamada' });
  const eliminada = await reutilizar.eliminadoConNombre('membresias', datos.nombre);
  let plan;
  if (eliminada) {
    plan = await Membresia.findByPk(eliminada);
    await plan.update({ en_web: true, recomendada: false, precio_oferta: null, oferta_hasta: null, ...datos, estado: datos.estado || 'Activo' });
    plan.recuperada = true;
  } else plan = await Membresia.create(datos);
  if (datos.recomendada) await unicaRecomendada(plan.id);
  require('./finOfertasService').reprogramar(); // por si trae oferta con hora de fin
  return plan;
}

// Devuelve el plan actualizado y los cambios (para la bitácora)
async function actualizar(id, data) {
  const plan = await buscar(id);
  const antes = plan.toJSON();
  const datos = soloCampos(data, CAMPOS);
  if (datos.nombre !== undefined) await require('../utils/reutilizar').exigirNombreLibre('membresias', String(datos.nombre), { excepto: plan.id, que: 'una membresía llamada' });
  if (datos.en_web === false && datos.recomendada === undefined) datos.recomendada = false; // deja de verse en la web: tampoco se recomienda
  validar(datos, false, plan.precio, plan.oferta_hasta);
  await plan.update(datos);
  if (datos.recomendada) { await unicaRecomendada(plan.id); await plan.reload(); }
  require('./finOfertasService').reprogramar(); // la oferta pudo cambiar su hora de fin
  return { plan, cambios: diferencias(antes, plan.toJSON(), CAMPOS) };
}

async function eliminar(id) {
  const plan = await buscar(id);
  await plan.update({ estado: 'Eliminado' });
  return plan;
}

module.exports = { listar, crear, actualizar, eliminar };
