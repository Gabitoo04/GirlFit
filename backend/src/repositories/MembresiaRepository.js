const { Membresia, Cliente } = require("../models");

class MembresiaRepository {
  async findAll() {
    return await Membresia.findAll({
      include: [{ model: Cliente }]
    });
  }
  async findById(id) {
    return await Membresia.findByPk(id, {
      include: [{ model: Cliente }]
    });
  }
  async create(data) {
    return await Membresia.create(data);
  }
  async update(id, data) {
    const record = await Membresia.findByPk(id);
    if (record) {
      return await record.update(data);
    }
    return null;
  }
  async delete(id) {
    const record = await Membresia.findByPk(id);
    if (record) {
      await record.destroy();
      return true;
    }
    return false;
  }
}

module.exports = new MembresiaRepository();
