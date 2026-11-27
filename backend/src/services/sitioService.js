// =============================================
// GIRL FIT - Sedes, Entrenadoras y Espacios (se muestran en la página web)
// =============================================
// Reglas y validaciones; el acceso a datos está en repositories/sitioRepository.js
const repo = require('../repositories/sitioRepository');
const { AppError } = require('../utils/errores');
const { esImagenReal } = require('../utils/imagen');
const validar = require('../utils/validar');

const ESTADOS = ['Activo', 'Inactivo'];
const MAX_FOTO = 2 * 1024 * 1024; // ~1.5 MB de imagen en base64

function numero(v, { campo, min, max }) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  if (!isFinite(n) || n < min || n > max) throw new AppError(`${campo} inválida.`);
  return n;
}
// Posición en la web: entero de 0 a 999 (vacío = 0); antes aceptaba -5 o 99999999 (la columna admite hasta 32767)
const orden = (v) => validar.entero(v, { campo: 'El orden', min: 0, max: 999, porDefecto: 0 });
const estado = (v) => (ESTADOS.includes(v) ? v : 'Activo');

// ---------- Sedes ----------
function datosSede(d) {
  return {
    nombre: validar.nombreCosa(d.nombre, { campo: 'El nombre de la sede', max: 120 }),
    direccion: validar.textoLibre(d.direccion, { campo: 'La dirección', obligatorio: true, max: 255, real: true, min: 5 }),
    horario: validar.textoLibre(d.horario, { campo: 'El horario', max: 150, real: true }),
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
    await require('../utils/reutilizar').exigirNombreLibre('sedes', d.nombre, { excepto: id, que: 'una sede llamada' });
    if (!await repo.sedes.actualizar(id, d)) throw new AppError('Sede no encontrada.', 404);
    return { id: Number(id), ...d };
  }
  // Mismo nombre que uno eliminado: se reutiliza (borrado lógico, sin duplicar)
  await require('../utils/reutilizar').exigirNombreLibre('sedes', d.nombre, { que: 'una sede llamada' });
  const eliminado = await require('../utils/reutilizar').eliminadoConNombre('sedes', d.nombre);
  if (eliminado) {
    await repo.reactivar('sedes', eliminado, d);
    return { id: eliminado, ...d };
  }
  return { id: await repo.sedes.crear(d), ...d };
}

async function eliminarSede(id) {
  const s = await repo.sedes.buscar(id);
  if (!s) throw new AppError('Sede no encontrada.', 404);
  await repo.sedes.eliminar(id);
  return s;
}

// Foto en base64 (PNG/JPG/WEBP) o ruta propia /img/...; nunca otra URL (evita contenido externo en la web)
function validarFoto(foto) {
  if (!/^\/img\//.test(foto) && (!/^data:image\/(png|jpe?g|webp);base64,/.test(foto) || !esImagenReal(foto))) throw new AppError('La foto debe ser una imagen PNG, JPG o WEBP.');
  if (foto.length > MAX_FOTO) throw new AppError('La foto es muy pesada (máximo 1.5 MB).');
}

// ---------- Entrenadoras ----------
function datosEntrenadora(d) {
  const foto = d.foto === undefined ? undefined : (d.foto || null);
  if (foto) validarFoto(foto);
  const datos = {
    nombre: validar.nombrePersona(d.nombre, { campo: 'El nombre' }),
    genero: d.genero === undefined || d.genero === '' ? 'Femenino' : (['Femenino', 'Masculino'].includes(d.genero) ? d.genero : (() => { throw new AppError('Elige el género: Femenino o Masculino.'); })()),
    especialidad: validar.textoLibre(d.especialidad, { campo: 'La especialidad', obligatorio: true, max: 120, real: true }),
    descripcion: validar.textoLibre(d.descripcion, { campo: 'La descripción', max: 500, real: true }),
    sede_id: d.sede_id ? Number(d.sede_id) : null,
    orden: orden(d.orden),
    estado: estado(d.estado)
  };
  if (foto !== undefined) datos.foto = foto; // sin cambio si no se envía
  return datos;
}

async function listarEntrenadoras({ publicas = false } = {}) {
  const filas = await repo.entrenadoras.listar(publicas);
  if (!publicas) return filas;
  // La web recibe la dirección de la foto (con caché larga), no la foto en base64
  const { urlFoto } = require('./fotosPublicasService');
  return filas.map(({ estado: _e, orden: _o, sede_id: _s, foto, ...resto }) => ({ ...resto, foto: urlFoto(`/api/publico/entrenadoras/${resto.id}/foto`, foto) }));
}

async function guardarEntrenadora(id, datos) {
  const d = datosEntrenadora(datos);
  if (d.sede_id && !await repo.sedes.buscar(d.sede_id)) throw new AppError('La sede elegida no existe.');
  if (id) {
    if (!await repo.entrenadoras.actualizar(id, d)) throw new AppError('Entrenadora no encontrada.', 404);
    return { id: Number(id), ...d };
  }
  // Mismo nombre que uno eliminado: se reutiliza (borrado lógico, sin duplicar)
  const eliminado = await require('../utils/reutilizar').eliminadoConNombre('entrenadoras', d.nombre);
  if (eliminado) {
    await repo.reactivar('entrenadoras', eliminado, d);
    return { id: eliminado, ...d };
  }
  return { id: await repo.entrenadoras.crear(d), ...d };
}

async function eliminarEntrenadora(id) {
  const e = await repo.entrenadoras.buscar(id);
  if (!e) throw new AppError('Entrenadora no encontrada.', 404);
  await repo.entrenadoras.eliminar(id);
  return e;
}

// ---------- Espacios (zona de pesas, cardio...: con fotos) ----------
const MAX_FOTOS_ESPACIO = 6;
const ICONO = /^bi-[a-z0-9-]{1,36}$/; // Bootstrap Icons, se muestra si el espacio no tiene fotos

function datosEspacio(d) {
  const datos = {
    nombre: validar.nombreCosa(d.nombre, { campo: 'El nombre del espacio', max: 120 }),
    descripcion: validar.textoLibre(d.descripcion, { campo: 'La descripción', max: 500, real: true }),
    icono: ICONO.test(String(d.icono || '')) ? d.icono : 'bi-stars',
    sede_id: d.sede_id ? Number(d.sede_id) : null,
    orden: orden(d.orden),
    estado: estado(d.estado)
  };
  if (d.fotos !== undefined) { // sin cambio si no se envía
    if (!Array.isArray(d.fotos)) throw new AppError('Fotos inválidas.');
    if (d.fotos.length > MAX_FOTOS_ESPACIO) throw new AppError(`Máximo ${MAX_FOTOS_ESPACIO} fotos por espacio.`);
    d.fotos.forEach(f => validarFoto(String(f)));
    datos.fotos = d.fotos.length ? JSON.stringify(d.fotos) : null;
  }
  return datos;
}

const conFotos = (e) => {
  let fotos = [];
  try { fotos = e.fotos ? JSON.parse(e.fotos) : []; } catch (err) { fotos = []; }
  return { ...e, fotos: Array.isArray(fotos) ? fotos : [] };
};

async function listarEspacios({ publicas = false } = {}) {
  const filas = (await repo.espacios.listar(publicas)).map(conFotos);
  if (!publicas) return filas;
  const { urlFoto } = require('./fotosPublicasService');
  return filas.map(({ estado: _e, orden: _o, sede_id: _s, fotos, ...resto }) =>
    ({ ...resto, fotos: fotos.map((f, i) => urlFoto(`/api/publico/espacios/${resto.id}/foto/${i}`, f)).filter(Boolean) }));
}

async function guardarEspacio(id, datos) {
  const d = datosEspacio(datos);
  if (d.sede_id && !await repo.sedes.buscar(d.sede_id)) throw new AppError('La sede elegida no existe.');
  if (id) {
    await require('../utils/reutilizar').exigirNombreLibre('espacios', d.nombre, { excepto: id, que: 'un espacio llamado' });
    if (!await repo.espacios.actualizar(id, d)) throw new AppError('Espacio no encontrado.', 404);
    return { id: Number(id), nombre: d.nombre };
  }
  // Mismo nombre que uno eliminado: se reutiliza (borrado lógico, sin duplicar)
  await require('../utils/reutilizar').exigirNombreLibre('espacios', d.nombre, { que: 'un espacio llamado' });
  const eliminado = await require('../utils/reutilizar').eliminadoConNombre('espacios', d.nombre);
  if (eliminado) {
    await repo.reactivar('espacios', eliminado, d);
    return { id: eliminado, nombre: d.nombre };
  }
  return { id: await repo.espacios.crear(d), nombre: d.nombre };
}

async function eliminarEspacio(id) {
  const e = await repo.espacios.buscar(id);
  if (!e) throw new AppError('Espacio no encontrado.', 404);
  await repo.espacios.eliminar(id);
  return e;
}

module.exports = {
  listarSedes, guardarSede, eliminarSede, listarEntrenadoras, guardarEntrenadora, eliminarEntrenadora,
  listarEspacios, guardarEspacio, eliminarEspacio
};
