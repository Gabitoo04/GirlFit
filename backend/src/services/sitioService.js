// =============================================
// GIRL FIT - Sedes y Entrenadoras (se muestran en la página web)
// =============================================
const { pool } = require('../config/db');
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

// ---------- Sedes ----------
function datosSede(d) {
  return {
    nombre: validar.textoLibre(d.nombre, { campo: 'El nombre de la sede', obligatorio: true, max: 120 }),
    direccion: validar.textoLibre(d.direccion, { campo: 'La dirección', obligatorio: true, max: 255 }),
    horario: validar.textoLibre(d.horario, { campo: 'El horario', max: 150 }),
    telefono: validar.celular(d.telefono, { campo: 'El teléfono' }),
    latitud: numero(d.latitud, { campo: 'Latitud', min: -90, max: 90 }),
    longitud: numero(d.longitud, { campo: 'Longitud', min: -180, max: 180 }),
    orden: Number.isInteger(Number(d.orden)) ? Number(d.orden) : 0,
    estado: ESTADOS.includes(d.estado) ? d.estado : 'Activo'
  };
}

async function listarSedes({ publicas = false } = {}) {
  const [filas] = await pool.query(
    `SELECT s.id, s.nombre, s.direccion, s.horario, s.telefono, s.latitud, s.longitud, s.orden, s.estado,
            (SELECT COUNT(*) FROM entrenadoras e WHERE e.sede_id = s.id AND e.estado = 'Activo') AS entrenadoras
     FROM sedes s WHERE ${publicas ? "s.estado = 'Activo'" : "s.estado <> 'Eliminado'"} ORDER BY s.orden, s.nombre`);
  return filas.map(s => ({ ...s, latitud: s.latitud === null ? null : Number(s.latitud), longitud: s.longitud === null ? null : Number(s.longitud) }));
}

async function guardarSede(id, datos) {
  const d = datosSede(datos);
  if (id) {
    const [r] = await pool.query("UPDATE sedes SET ? WHERE id = ? AND estado <> 'Eliminado'", [d, id]);
    if (!r.affectedRows) throw new AppError('Sede no encontrada.', 404);
    return { id: Number(id), ...d };
  }
  const [r] = await pool.query('INSERT INTO sedes SET ?', [d]);
  return { id: r.insertId, ...d };
}

async function eliminarSede(id) {
  const [[s]] = await pool.query("SELECT nombre FROM sedes WHERE id = ? AND estado <> 'Eliminado'", [id]);
  if (!s) throw new AppError('Sede no encontrada.', 404);
  await pool.query("UPDATE sedes SET estado = 'Eliminado' WHERE id = ?", [id]);
  await pool.query('UPDATE entrenadoras SET sede_id = NULL WHERE sede_id = ?', [id]);
  return s;
}

// ---------- Entrenadoras ----------
function datosEntrenadora(d) {
  let foto = d.foto === undefined ? undefined : (d.foto || null);
  if (foto) {
    if (!/^data:image\/(png|jpe?g|webp);base64,/.test(foto) && !/^\/img\//.test(foto)) throw new AppError('La foto debe ser una imagen PNG, JPG o WEBP.');
    if (foto.length > MAX_FOTO) throw new AppError('La foto es muy pesada (máximo 1.5 MB).');
  }
  const datos = {
    nombre: validar.nombrePersona(d.nombre, { campo: 'El nombre' }),
    especialidad: validar.textoLibre(d.especialidad, { campo: 'La especialidad', obligatorio: true, max: 120 }),
    descripcion: validar.textoLibre(d.descripcion, { campo: 'La descripción', max: 500 }),
    sede_id: d.sede_id ? Number(d.sede_id) : null,
    orden: Number.isInteger(Number(d.orden)) ? Number(d.orden) : 0,
    estado: ESTADOS.includes(d.estado) ? d.estado : 'Activo'
  };
  if (foto !== undefined) datos.foto = foto;
  return datos;
}

async function listarEntrenadoras({ publicas = false } = {}) {
  const [filas] = await pool.query(
    `SELECT e.id, e.nombre, e.especialidad, e.descripcion, e.foto, e.sede_id, e.orden, e.estado, s.nombre AS sede
     FROM entrenadoras e LEFT JOIN sedes s ON s.id = e.sede_id AND s.estado <> 'Eliminado'
     WHERE ${publicas ? "e.estado = 'Activo'" : "e.estado <> 'Eliminado'"} ORDER BY e.orden, e.nombre`);
  return publicas ? filas.map(({ estado, orden, sede_id, ...resto }) => resto) : filas;
}

async function guardarEntrenadora(id, datos) {
  const d = datosEntrenadora(datos);
  if (d.sede_id) {
    const [[s]] = await pool.query("SELECT id FROM sedes WHERE id = ? AND estado <> 'Eliminado'", [d.sede_id]);
    if (!s) throw new AppError('La sede elegida no existe.');
  }
  if (id) {
    const [r] = await pool.query("UPDATE entrenadoras SET ? WHERE id = ? AND estado <> 'Eliminado'", [d, id]);
    if (!r.affectedRows) throw new AppError('Entrenadora no encontrada.', 404);
    return { id: Number(id), ...d };
  }
  const [r] = await pool.query('INSERT INTO entrenadoras SET ?', [d]);
  return { id: r.insertId, ...d };
}

async function eliminarEntrenadora(id) {
  const [[e]] = await pool.query("SELECT nombre FROM entrenadoras WHERE id = ? AND estado <> 'Eliminado'", [id]);
  if (!e) throw new AppError('Entrenadora no encontrada.', 404);
  await pool.query("UPDATE entrenadoras SET estado = 'Eliminado', foto = NULL WHERE id = ?", [id]);
  return e;
}

module.exports = { listarSedes, guardarSede, eliminarSede, listarEntrenadoras, guardarEntrenadora, eliminarEntrenadora };
