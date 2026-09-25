const RutinaRepository = require("../repositories/RutinaRepository");

class RutinaService {
  async getAll() {
    return await RutinaRepository.findAll();
  }
  async getById(id) {
    return await RutinaRepository.findById(id);
  }
  async create(data) {
    return await RutinaRepository.create(data);
  }
  async update(id, data) {
    return await RutinaRepository.update(id, data);
  }
  async delete(id) {
    return await RutinaRepository.delete(id);
  }

}

module.exports = new RutinaService();
