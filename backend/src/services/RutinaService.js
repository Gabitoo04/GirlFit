const RutinaRepository = require("../repositories/RutinaRepository");
const { AppError, soloCampos } = require("../utils/errores");

const CAMPOS = ['nombre', 'dias_semana', 'grupos_musculares', 'ejercicios', 'estado'];

function validar(datos, esNuevo) {
  if (esNuevo && (!datos.nombre || !String(datos.nombre).trim())) throw new AppError('El nombre de la rutina es obligatorio.');
  if (datos.estado !== undefined && !['Activa', 'Inactiva'].includes(datos.estado)) throw new AppError('Estado inválido (para eliminar usa el botón Eliminar).');
}

class RutinaService {
  async getAll() {
    return await RutinaRepository.findAll();
  }
  async getById(id) {
    return await RutinaRepository.findById(id);
  }
  async create(data) {
    const datos = soloCampos(data, CAMPOS);
    validar(datos, true);
    return await RutinaRepository.create(datos);
  }
  async update(id, data) {
    const datos = soloCampos(data, CAMPOS);
    validar(datos, false);
    return await RutinaRepository.update(id, datos);
  }
  async delete(id) {
    return await RutinaRepository.delete(id);
  }
}

module.exports = new RutinaService();
