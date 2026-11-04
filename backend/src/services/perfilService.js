const perfilRepository = require('../repositories/perfilRepository');
const { invalidarCachePermisos, obtenerRutasPerfil } = require('../middlewares/authMiddleware');
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');

// Quien no es Admin y tiene el módulo Perfiles no puede darse más poder del que tiene:
//   - no toca el perfil Admin ni su propio perfil, y
//   - solo puede dar módulos que él mismo tiene.
// quien = nombre del perfil de la sesión (sesionVigente.js lo mantiene al día)
async function revisarPermiso(quien, perfilDestino, opcionesIds) {
  if (quien === 'Admin') return;
  if (perfilDestino && perfilDestino.nombre === 'Admin') throw new AppError('Solo el administrador puede cambiar el perfil Administrador.', 403);
  if (perfilDestino && perfilDestino.nombre === quien) throw new AppError('No puedes cambiar los permisos de tu propio perfil.', 403);
  if (!Array.isArray(opcionesIds) || opcionesIds.length === 0) return;
  const [filas] = await pool.query('SELECT ruta FROM opciones WHERE id IN (?)', [opcionesIds.map(Number)]);
  const propias = await obtenerRutasPerfil(quien);
  const ajenas = filas.map(f => f.ruta).filter(r => !propias.has(r));
  if (ajenas.length) throw new AppError(`Solo puedes dar módulos que tu perfil tiene (no tienes: ${ajenas.join(', ')}).`, 403);
}

// Datos del formulario de Perfiles, revisados (antes, un nombre vacío, una lista rara de módulos o un estado
// inventado llegaban a la base y la operación se caía con un error 500)
const validar = require('../utils/validar');
const ESTADOS = ['Activo', 'Inactivo'];
function datosPerfil(data, { parcial = false } = {}) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new AppError('Datos del perfil inválidos.');
  const r = {};
  if (!parcial || data.nombre !== undefined) {
    const nombre = validar.textoLibre(data.nombre, { campo: 'El nombre del perfil', obligatorio: true, max: 100 });
    if (nombre.length < 3) throw new AppError('El nombre del perfil debe tener al menos 3 letras.');
    if (!/^[\p{L}0-9 ._-]+$/u.test(nombre)) throw new AppError('El nombre del perfil solo puede tener letras, números y espacios.');
    r.nombre = nombre;
  }
  if (data.descripcion !== undefined) r.descripcion = validar.textoLibre(data.descripcion, { campo: 'La descripción', max: 255 });
  if (data.estado !== undefined) {
    if (!ESTADOS.includes(data.estado)) throw new AppError('Estado inválido (Activo o Inactivo).');
    r.estado = data.estado;
  }
  if (data.opciones !== undefined) {
    if (!Array.isArray(data.opciones) || data.opciones.length > 100 || data.opciones.some(o => !Number.isInteger(Number(o)) || Number(o) < 1 || Number(o) > 100000)) {
      throw new AppError('Los módulos elegidos no son válidos.');
    }
    r.opciones = [...new Set(data.opciones.map(Number))];
  }
  return r;
}

class PerfilService {
  async obtenerPerfiles() {
    return await perfilRepository.findAll();
  }
  
  async obtenerOpciones() {
    return await perfilRepository.getOpciones();
  }

  async crearPerfil(entrada, quien = 'Admin') {
    const data = datosPerfil(entrada);
    const existe = await perfilRepository.findByName(data.nombre);
    await revisarPermiso(quien, existe, data.opciones);
    if (existe) {
      if (existe.estado === 'Eliminado' || existe.estado === 'Inactivo') {
        // En lugar de fallar, reciclamos el perfil que estaba oculto
        const reciclado = await perfilRepository.update(existe.id, {
          descripcion: data.descripcion,
          estado: data.estado || 'Activo'
        }, data.opciones);
        invalidarCachePermisos();
        return reciclado;
      }
      throw new AppError('El nombre de perfil ya existe.', 409);
    }

    const nuevo = await perfilRepository.create({
      nombre: data.nombre,
      descripcion: data.descripcion,
      estado: data.estado || 'Activo'
    }, data.opciones); // data.opciones es un array de IDs: [1, 3, 5]
    invalidarCachePermisos();
    return nuevo;
  }

  async actualizarPerfil(id, entrada, quien = 'Admin') {
    const data = datosPerfil(entrada, { parcial: true });
    const actual = await perfilRepository.findById(id);
    if (!actual) throw new AppError('Perfil no encontrado.', 404);
    await revisarPermiso(quien, actual, data.opciones);
    // El perfil Administrador conserva su nombre: el sistema lo reconoce así (acceso total)
    if (actual.nombre === 'Admin' && data.nombre !== undefined && data.nombre !== 'Admin') throw new AppError('El perfil Administrador no se puede renombrar.', 403);
    if (actual.nombre === 'Admin' && data.estado !== undefined && data.estado !== 'Activo') throw new AppError('El perfil Administrador no se puede desactivar.', 403);
    const existe = data.nombre !== undefined ? await perfilRepository.findByName(data.nombre) : null;
    if (existe && existe.id !== parseInt(id)) {
      throw new AppError('El nombre de perfil ya está en uso por otro.', 409);
    }
    const actualizado = await perfilRepository.update(id, {
      nombre: data.nombre,
      descripcion: data.descripcion,
      estado: data.estado
    }, data.opciones);
    invalidarCachePermisos(); // Los módulos se bloquean/desbloquean al instante

    if (!actualizado) throw new AppError('Perfil no encontrado.', 404);
    return actualizado;
  }

  async eliminarPerfil(id, quien = 'Admin') {
    // Protección: El perfil "Admin" es intocable
    const perfil = await perfilRepository.findById(id);
    if (!perfil) throw new AppError('Perfil no encontrado.', 404);
    if (perfil.nombre === 'Admin') {
      throw new AppError('El perfil Administrador no puede ser eliminado.', 403);
    }
    await revisarPermiso(quien, perfil, null);
    const eliminado = await perfilRepository.delete(id);
    invalidarCachePermisos();
    if (!eliminado) throw new AppError('Perfil no encontrado.', 404);
    return eliminado;
  }
}

module.exports = new PerfilService();
