const { Rutina } = require("../models");

class RutinaRepository {
  async findAll() {
    return await Rutina.findAll();
  }
  async findById(id) {
    return await Rutina.findByPk(id);
  }
  async create(data) {
    return await Rutina.create(data);
  }
  async update(id, data) {
    const record = await Rutina.findByPk(id);
    if (record) {
      return await record.update(data);
    }
    return null;
  }
  async delete(id) {
    const record = await Rutina.findByPk(id);
    if (record) {
      await record.destroy();
      return true;
    }
    return false;
  }
}

module.exports = new RutinaRepository();
