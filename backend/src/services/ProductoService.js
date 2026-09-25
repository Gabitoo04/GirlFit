const ProductoRepository = require("../repositories/ProductoRepository");

class ProductoService {
  async getAll() {
    return await ProductoRepository.findAll();
  }
  async getById(id) {
    return await ProductoRepository.findById(id);
  }
  async create(data) {
    return await ProductoRepository.create(data);
  }
  async update(id, data) {
    return await ProductoRepository.update(id, data);
  }
  async delete(id) {
    return await ProductoRepository.delete(id);
  }

}

module.exports = new ProductoService();
