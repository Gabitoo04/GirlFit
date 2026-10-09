const clienteRepository = require('../repositories/clienteRepository');
const { AppError } = require('../utils/errores');
const { datosClienta } = require('../utils/validar');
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
    const datos = datosClienta(data);
    const existe = await clienteRepository.findByDocumentoOrCorreo(datos.documento, datos.correo);
    if (existe) {
      // Una clienta eliminada que vuelve: se reutiliza su registro
      if (existe.estado === 'Eliminado') return await clienteRepository.update(existe.id, { ...datos, estado: 'Activo' });
      throw new AppError('El DNI o el correo ya está registrado en otra clienta.');
    }
    return await clienteRepository.create({ ...datos, estado: 'Activo' });
  }

  async actualizarCliente(id, data, usuarioSesionId) {
    const payload = datosClienta(data);

    // Validar conflicto de documento o correo con OTRA clienta
    const existe = await clienteRepository.findByDocumentoOrCorreo(payload.documento, payload.correo, parseInt(id));
    if (existe) throw new AppError('El DNI o el correo ya pertenece a otra clienta.');

    const previo = await clienteRepository.findById(id);
    if (previo && (previo.correo || null) !== (payload.correo || null)) payload.correo_verificado = false;
    const actualizado = await clienteRepository.update(id, payload);
    if (!actualizado) throw new AppError('Clienta no encontrada.', 404);
    
    // TODO: Invocar servicio de bitácora para registrar 'MODIFICACION_CLIENTE'
    return actualizado;
  }

  // Baja lógica. Sus membresías activas se cancelan (ya no es socia); la bitácora la registra el controlador.
  async eliminarCliente(id, usuarioSesionId) {
    const eliminado = await clienteRepository.logicalDelete(id);
    if (!eliminado) throw new AppError('Clienta no encontrada.', 404);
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
