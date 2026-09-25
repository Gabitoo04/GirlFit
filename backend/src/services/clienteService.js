const clienteRepository = require('../repositories/clienteRepository');

class ClienteService {
  async obtenerClientes() {
    return await clienteRepository.findAll();
  }

  async crearCliente(data, usuarioSesionId) {
    // Validar si ya existe el documento o correo (si no son nulos)
    if (data.documento || data.correo) {
      const existe = await clienteRepository.findByDocumentoOrCorreo(data.documento, data.correo);
      if (existe) {
        if (existe.estado === 'Eliminado') {
          return await clienteRepository.update(existe.id, {
            documento: data.documento || null,
            nombre: data.nombre,
            telefono: data.telefono || null,
            correo: data.correo || null,
            direccion: data.direccion || null,
            estado: data.estado || 'Activo'
          });
        }
        throw new Error('El documento o correo ya se encuentra registrado.');
      }
    }

    const nuevoCliente = await clienteRepository.create({
      documento: data.documento || null,
      nombre: data.nombre,
      telefono: data.telefono || null,
      correo: data.correo || null,
      direccion: data.direccion || null,
      estado: data.estado || 'Activo'
    });

    // TODO: Invocar servicio de bitácora para registrar 'CREACION_CLIENTE'
    return nuevoCliente;
  }

  async actualizarCliente(id, data, usuarioSesionId) {
    // Validar conflicto de documento o correo con OTRO cliente
    if (data.documento || data.correo) {
      const existe = await clienteRepository.findByDocumentoOrCorreo(data.documento, data.correo);
      if (existe && existe.id !== parseInt(id)) {
        throw new Error('El documento o correo ya pertenece a otro cliente.');
      }
    }

    const actualizado = await clienteRepository.update(id, data);
    if (!actualizado) throw new Error('Cliente no encontrado.');
    
    // TODO: Invocar servicio de bitácora para registrar 'MODIFICACION_CLIENTE'
    return actualizado;
  }

  async eliminarCliente(id, usuarioSesionId) {
    const eliminado = await clienteRepository.logicalDelete(id);
    if (!eliminado) throw new Error('Cliente no encontrado.');
    
    // TODO: Invocar servicio de bitácora para registrar 'ELIMINACION_CLIENTE'
    return eliminado;
  }
}

module.exports = new ClienteService();
