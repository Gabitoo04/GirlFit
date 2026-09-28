const { ClienteMembresia, Cliente } = require("../models");

class MembresiaRepository {
  async findAll() {
    return await ClienteMembresia.findAll({
      include: [{ model: Cliente }]
    });
  }
  async findById(id) {
    return await ClienteMembresia.findByPk(id, {
      include: [{ model: Cliente }]
    });
  }
  async create(data) {
    return await ClienteMembresia.create(data);
  }
  async update(id, data) {
    const record = await ClienteMembresia.findByPk(id);
    if (record) {
      return await record.update(data);
    }
    return null;
  }
  async delete(id) {
    const record = await ClienteMembresia.findByPk(id);
    if (record) {
      await record.destroy();
      return true;
    }
    return false;
  }
}

module.exports = new MembresiaRepository();
