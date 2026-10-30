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

class PerfilService {
  async obtenerPerfiles() {
    return await perfilRepository.findAll();
  }
  
  async obtenerOpciones() {
    return await perfilRepository.getOpciones();
  }

  async crearPerfil(data, quien = 'Admin') {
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
      throw new Error('El nombre de perfil ya existe.');
    }

    const nuevo = await perfilRepository.create({
      nombre: data.nombre,
      descripcion: data.descripcion,
      estado: data.estado || 'Activo'
    }, data.opciones); // data.opciones es un array de IDs: [1, 3, 5]
    invalidarCachePermisos();
    return nuevo;
  }

  async actualizarPerfil(id, data, quien = 'Admin') {
    const actual = await perfilRepository.findById(id);
    if (!actual) throw new AppError('Perfil no encontrado.', 404);
    await revisarPermiso(quien, actual, data.opciones);
    // El perfil Administrador conserva su nombre: el sistema lo reconoce así (acceso total)
    if (actual.nombre === 'Admin' && data.nombre !== undefined && data.nombre !== 'Admin') throw new AppError('El perfil Administrador no se puede renombrar.', 403);
    if (actual.nombre === 'Admin' && data.estado !== undefined && data.estado !== 'Activo') throw new AppError('El perfil Administrador no se puede desactivar.', 403);
    const existe = await perfilRepository.findByName(data.nombre);
    if (existe && existe.id !== parseInt(id)) {
      throw new Error('El nombre de perfil ya está en uso por otro.');
    }
    const actualizado = await perfilRepository.update(id, {
      nombre: data.nombre,
      descripcion: data.descripcion,
      estado: data.estado
    }, data.opciones);
    invalidarCachePermisos(); // Los módulos se bloquean/desbloquean al instante

    if (!actualizado) throw new Error('Perfil no encontrado.');
    return actualizado;
  }

  async eliminarPerfil(id, quien = 'Admin') {
    // Protección: El perfil "Admin" es intocable
    const perfil = await perfilRepository.findById(id);
    if (!perfil) throw new Error('Perfil no encontrado.');
    if (perfil.nombre === 'Admin') {
      throw new Error('El perfil Administrador no puede ser eliminado.');
    }
    await revisarPermiso(quien, perfil, null);
    const eliminado = await perfilRepository.delete(id);
    invalidarCachePermisos();
    if (!eliminado) throw new Error('Perfil no encontrado.');
    return eliminado;
  }
}

module.exports = new PerfilService();
