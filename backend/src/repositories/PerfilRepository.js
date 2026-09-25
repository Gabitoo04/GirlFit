const { Perfil, Opcion } = require('../models');

class PerfilRepository {
  async findAll() {
    return await Perfil.findAll({
      where: { estado: 'Activo' },
      include: [{ model: Opcion, as: 'opciones' }]
    });
  }

  async findById(id) {
    return await Perfil.findByPk(id, {
      include: [{ model: Opcion, as: 'opciones' }]
    });
  }

  async findByName(nombre) {
    return await Perfil.findOne({ where: { nombre } });
  }

  async create(data, opcionesIds = []) {
    const perfil = await Perfil.create(data);
    if (opcionesIds && opcionesIds.length > 0) {
      await perfil.setOpciones(opcionesIds);
    }
    return this.findById(perfil.id);
  }

  async update(id, data, opcionesIds) {
    const perfil = await Perfil.findByPk(id);
    if (!perfil) return null;
    await perfil.update(data);
    
    if (opcionesIds) {
      await perfil.setOpciones(opcionesIds);
    }
    return this.findById(id);
  }

  async delete(id) {
    const perfil = await Perfil.findByPk(id);
    if (!perfil) return null;
    return await perfil.update({ estado: 'Eliminado' });
  }

  // Listar todas las opciones disponibles en el sistema (Para mostrar en checkboxes del Frontend)
  async getOpciones() {
    return await Opcion.findAll({ where: { estado: 'Activo' } });
  }
}

module.exports = new PerfilRepository();
