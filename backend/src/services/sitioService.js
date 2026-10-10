// =============================================
// GIRL FIT - Sedes y Entrenadoras (se muestran en la página web)
// =============================================
// Reglas y validaciones; el acceso a datos está en repositories/sitioRepository.js
const repo = require('../repositories/sitioRepository');
const { AppError } = require('../utils/errores');
const validar = require('../utils/validar');

const ESTADOS = ['Activo', 'Inactivo'];
const MAX_FOTO = 2 * 1024 * 1024; // ~1.5 MB de imagen en base64

function numero(v, { campo, min, max }) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  if (!isFinite(n) || n < min || n > max) throw new AppError(`${campo} inválida.`);
  return n;
}
const orden = (v) => (Number.isInteger(Number(v)) ? Number(v) : 0);
const estado = (v) => (ESTADOS.includes(v) ? v : 'Activo');

// ---------- Sedes ----------
function datosSede(d) {
  return {
    nombre: validar.textoLibre(d.nombre, { campo: 'El nombre de la sede', obligatorio: true, max: 120 }),
    direccion: validar.textoLibre(d.direccion, { campo: 'La dirección', obligatorio: true, max: 255 }),
    horario: validar.textoLibre(d.horario, { campo: 'El horario', max: 150 }),
    telefono: validar.celular(d.telefono, { campo: 'El teléfono' }),
    latitud: numero(d.latitud, { campo: 'Latitud', min: -90, max: 90 }),
    longitud: numero(d.longitud, { campo: 'Longitud', min: -180, max: 180 }),
    orden: orden(d.orden),
    estado: estado(d.estado)
  };
}

async function listarSedes({ publicas = false } = {}) {
  const filas = await repo.sedes.listar(publicas);
  return filas.map(s => ({ ...s, latitud: s.latitud === null ? null : Number(s.latitud), longitud: s.longitud === null ? null : Number(s.longitud) }));
}

async function guardarSede(id, datos) {
  const d = datosSede(datos);
  if (id) {
    if (!await repo.sedes.actualizar(id, d)) throw new AppError('Sede no encontrada.', 404);
    return { id: Number(id), ...d };
  }
  return { id: await repo.sedes.crear(d), ...d };
}

async function eliminarSede(id) {
  const s = await repo.sedes.buscar(id);
  if (!s) throw new AppError('Sede no encontrada.', 404);
  await repo.sedes.eliminar(id);
  return s;
}

// ---------- Entrenadoras ----------
function datosEntrenadora(d) {
  const foto = d.foto === undefined ? undefined : (d.foto || null);
  if (foto) {
    if (!/^data:image\/(png|jpe?g|webp);base64,/.test(foto) && !/^\/img\//.test(foto)) throw new AppError('La foto debe ser una imagen PNG, JPG o WEBP.');
    if (foto.length > MAX_FOTO) throw new AppError('La foto es muy pesada (máximo 1.5 MB).');
  }
  const datos = {
    nombre: validar.nombrePersona(d.nombre, { campo: 'El nombre' }),
    especialidad: validar.textoLibre(d.especialidad, { campo: 'La especialidad', obligatorio: true, max: 120 }),
    descripcion: validar.textoLibre(d.descripcion, { campo: 'La descripción', max: 500 }),
    sede_id: d.sede_id ? Number(d.sede_id) : null,
    orden: orden(d.orden),
    estado: estado(d.estado)
  };
  if (foto !== undefined) datos.foto = foto; // sin cambio si no se envía
  return datos;
}

async function listarEntrenadoras({ publicas = false } = {}) {
  const filas = await repo.entrenadoras.listar(publicas);
  return publicas ? filas.map(({ estado: _e, orden: _o, sede_id: _s, ...resto }) => resto) : filas;
}

async function guardarEntrenadora(id, datos) {
  const d = datosEntrenadora(datos);
  if (d.sede_id && !await repo.sedes.buscar(d.sede_id)) throw new AppError('La sede elegida no existe.');
  if (id) {
    if (!await repo.entrenadoras.actualizar(id, d)) throw new AppError('Entrenadora no encontrada.', 404);
    return { id: Number(id), ...d };
  }
  return { id: await repo.entrenadoras.crear(d), ...d };
}

async function eliminarEntrenadora(id) {
  const e = await repo.entrenadoras.buscar(id);
  if (!e) throw new AppError('Entrenadora no encontrada.', 404);
  await repo.entrenadoras.eliminar(id);
  return e;
}

module.exports = { listarSedes, guardarSede, eliminarSede, listarEntrenadoras, guardarEntrenadora, eliminarEntrenadora };
