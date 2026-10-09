const clienteRepository = require('../repositories/clienteRepository');
const { nombreModelo } = require('./facial');

class ClienteService {
  async obtenerClientes() {
    const clientes = await clienteRepository.findAll();
    const { pool } = require('../config/db');
    // Solo cuentan los patrones del modelo facial activo; los de modelos anteriores requieren re-registro
    const [counts] = await pool.execute(
      'SELECT cliente_id, SUM(modelo = ?) AS actuales, SUM(modelo <> ?) AS antiguos FROM patrones_faciales GROUP BY cliente_id',
      [nombreModelo(), nombreModelo()]
    );
    const [countsHuella1] = await pool.execute('SELECT cliente_id, COUNT(*) as c FROM credenciales_huella_clientes GROUP BY cliente_id');

    const map = {};
    counts.forEach(r => map[r.cliente_id] = r);

    const mapHuella = {};
    countsHuella1.forEach(r => mapHuella[r.cliente_id] = r.c);

    return clientes.map(c => {
      const cl = c.toJSON();
      cl.patrones_count = Number(map[cl.id]?.actuales || 0);
      cl.patrones_antiguos = Number(map[cl.id]?.antiguos || 0);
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
    // Solo campos editables; vacíos como NULL para no chocar con los índices UNIQUE
    const limpio = (v) => (typeof v === 'string' ? v.trim() : v) || null;
    const payload = {
      documento: limpio(data.documento),
      nombre: data.nombre,
      telefono: limpio(data.telefono),
      correo: limpio(data.correo),
      direccion: limpio(data.direccion)
    };
    if (!payload.nombre) throw new Error('El nombre es obligatorio.');

    // Validar conflicto de documento o correo con OTRO cliente
    const existe = await clienteRepository.findByDocumentoOrCorreo(payload.documento, payload.correo, parseInt(id));
    if (existe) {
      throw new Error('El documento o correo ya pertenece a otro cliente.');
    }

    const actualizado = await clienteRepository.update(id, payload);
    if (!actualizado) throw new Error('Cliente no encontrado.');
    
    // TODO: Invocar servicio de bitácora para registrar 'MODIFICACION_CLIENTE'
    return actualizado;
  }

  // Baja lógica. Sus membresías activas se cancelan (ya no es socia); la bitácora la registra el controlador.
  async eliminarCliente(id, usuarioSesionId) {
    const eliminado = await clienteRepository.logicalDelete(id);
    if (!eliminado) throw new Error('Cliente no encontrado.');
    const { pool } = require('../config/db');
    const [activas] = await pool.query("SELECT id, tipo FROM clientes_membresias WHERE cliente_id = ? AND estado = 'Activa'", [eliminado.id]);
    if (activas.length) {
      await pool.query(
        "UPDATE clientes_membresias SET estado = 'Cancelada', observaciones = CONCAT(IFNULL(CONCAT(observaciones, ' | '), ''), 'Cancelada al eliminar a la clienta') WHERE cliente_id = ? AND estado = 'Activa'",
        [eliminado.id]);
    }
    eliminado.membresiasCanceladas = activas;
    return eliminado;
  }
}

module.exports = new ClienteService();
