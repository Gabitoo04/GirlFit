const { Producto } = require("../models");

class ProductoRepository {
  async findAll() {
    return await Producto.findAll({ where: { estado: ['Activo', 'Inactivo'] } });
  }
  async findById(id) {
    return await Producto.findByPk(id);
  }
  async create(data) {
    return await Producto.create(data);
  }
  async update(id, data) {
    const record = await Producto.findByPk(id);
    if (record) {
      return await record.update(data);
    }
    return null;
  }
  async delete(id) {
    const record = await Producto.findByPk(id);
    if (record) {
      await record.update({ estado: 'Eliminado' });
      return true;
    }
    return false;
  }
}

module.exports = new ProductoRepository();
