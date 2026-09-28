const clienteRepository = require('../repositories/clienteRepository');

class ClienteService {
  async obtenerClientes() {
    const clientes = await clienteRepository.findAll();
    const { pool } = require('../config/db');
    const [counts] = await pool.execute('SELECT cliente_id, COUNT(*) as c FROM patrones_faciales GROUP BY cliente_id');
    const [countsHuella1] = await pool.execute('SELECT cliente_id, COUNT(*) as c FROM credenciales_huella_clientes GROUP BY cliente_id');
    const [countsHuella2] = await pool.execute('SELECT cliente_id, COUNT(*) as c FROM credenciales_biometricas GROUP BY cliente_id');

    const map = {};
    counts.forEach(r => map[r.cliente_id] = r.c);
    
    const mapHuella = {};
    countsHuella1.forEach(r => mapHuella[r.cliente_id] = r.c);
    countsHuella2.forEach(r => mapHuella[r.cliente_id] = (mapHuella[r.cliente_id] || 0) + r.c);

    return clientes.map(c => {
      const cl = c.toJSON();
      cl.patrones_count = map[cl.id] || 0;
      cl.huella_count = mapHuella[cl.id] || 0;
      return cl;
    });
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
