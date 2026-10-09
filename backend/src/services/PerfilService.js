const perfilRepository = require('../repositories/PerfilRepository');
const { invalidarCachePermisos } = require('../middlewares/authMiddleware');

class PerfilService {
  async obtenerPerfiles() {
    return await perfilRepository.findAll();
  }
  
  async obtenerOpciones() {
    return await perfilRepository.getOpciones();
  }

  async crearPerfil(data) {
    const existe = await perfilRepository.findByName(data.nombre);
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

  async actualizarPerfil(id, data) {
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

  async eliminarPerfil(id) {
    // Protección: El perfil "Admin" es intocable
    const perfil = await perfilRepository.findById(id);
    if (!perfil) throw new Error('Perfil no encontrado.');
    if (perfil.nombre === 'Admin') {
      throw new Error('El perfil Administrador no puede ser eliminado.');
    }
    const eliminado = await perfilRepository.delete(id);
    invalidarCachePermisos();
    if (!eliminado) throw new Error('Perfil no encontrado.');
    return eliminado;
  }
}

module.exports = new PerfilService();
