// =============================================
// GIRL FIT - Catálogo de planes (tabla membresias)
// =============================================
const { Membresia } = require('../models');
const { AppError, soloCampos } = require('../utils/errores');
const { conPrecioVigente, validarOferta } = require('../utils/constantes');
const { diferencias } = require('./bitacoraService');

const CAMPOS = ['nombre', 'precio', 'precio_oferta', 'oferta_hasta', 'duracion_dias', 'beneficios', 'estado'];

function validar(datos, esNuevo, precioActual) {
  validarOferta(datos, precioActual, AppError);
  if (esNuevo && (!datos.nombre || !String(datos.nombre).trim())) throw new AppError('El nombre del plan es obligatorio.');
  if (datos.precio !== undefined || esNuevo) {
    const p = Number(datos.precio);
    if (!isFinite(p) || p <= 0) throw new AppError('El precio del plan debe ser mayor a 0.');
  }
  if (datos.duracion_dias !== undefined || esNuevo) {
    const d = Number(datos.duracion_dias);
    if (!Number.isInteger(d) || d <= 0) throw new AppError('La duración debe ser un número entero de días mayor a 0.');
  }
  if (datos.estado !== undefined && !['Activo', 'Inactivo'].includes(datos.estado)) throw new AppError('Estado inválido.');
}

async function buscar(id) {
  const plan = await Membresia.findByPk(id);
  if (!plan || plan.estado === 'Eliminado') throw new AppError('Plan no encontrado.', 404);
  return plan;
}

// Planes activos e inactivos, con el precio que se cobra hoy (oferta vigente)
async function listar() {
  const planes = await Membresia.findAll({ where: { estado: ['Activo', 'Inactivo'] } });
  return planes.map(p => conPrecioVigente(p.toJSON()));
}

async function crear(data) {
  const datos = soloCampos(data, CAMPOS);
  validar(datos, true);
  return Membresia.create(datos);
}

// Devuelve el plan actualizado y los cambios (para la bitácora)
async function actualizar(id, data) {
  const plan = await buscar(id);
  const antes = plan.toJSON();
  const datos = soloCampos(data, CAMPOS);
  validar(datos, false, plan.precio);
  await plan.update(datos);
  return { plan, cambios: diferencias(antes, plan.toJSON(), CAMPOS) };
}

async function eliminar(id) {
  const plan = await buscar(id);
  await plan.update({ estado: 'Eliminado' });
  return plan;
}

module.exports = { listar, crear, actualizar, eliminar };
