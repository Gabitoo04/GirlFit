const MembresiaRepository = require("../repositories/MembresiaRepository");

class MembresiaService {
  async getAll() {
    return await MembresiaRepository.findAll();
  }
  async getById(id) {
    return await MembresiaRepository.findById(id);
  }
  async create(data) {
    return await MembresiaRepository.create(data);
  }
  async update(id, data) {
    return await MembresiaRepository.update(id, data);
  }
  async delete(id) {
    return await MembresiaRepository.delete(id);
  }

  async getCatalogo() {
    // Retorna catalogo de membresias
    return await MembresiaRepository.findAll();
  }

}

module.exports = new MembresiaService();
