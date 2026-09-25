const asistenciaRepository = require('../repositories/asistenciaRepository');
const { Membresia } = require('../models');
const { Op } = require('sequelize');

class AsistenciaService {
  async registrarIngreso(cliente_id, metodo) {
    // Verificar si el cliente tiene membresía activa
    const membresiaActiva = await Membresia.findOne({
      where: {
        cliente_id,
        estado: 'Activa',
        fecha_vencimiento: { [Op.gte]: new Date() }
      }
    });

    let estado = 'Aprobado';
    let notas = 'Ingreso correcto';

    if (!membresiaActiva) {
      estado = 'Denegado';
      notas = 'Sin membresía activa o vencida';
    }

    const registro = await asistenciaRepository.registrar(cliente_id, metodo, estado, notas);
    return { estado, notas, registro };
  }

  async obtenerAsistenciasHoy() {
    return await asistenciaRepository.listarHoy();
  }
}
module.exports = new AsistenciaService();