const { Producto } = require("../models");

class ProductoRepository {
  async findAll() {
    return await Producto.findAll({ where: { estado: ['Activo', 'Inactivo'] } });
  }
  // Sin las fotos (pesan): cuántas tiene y su versión, para armar sus direcciones
  async findAllSinFotos() {
    const { sequelize } = require('../models');
    const { SQL_N_FOTOS, SQL_FOTOS_V } = require('../services/fotosPublicasService');
    return await Producto.findAll({
      where: { estado: ['Activo', 'Inactivo'] },
      attributes: { exclude: ['imagen', 'imagenes'], include: [[sequelize.literal(SQL_N_FOTOS), 'n_fotos'], [sequelize.literal(SQL_FOTOS_V), 'fotos_v']] }
    });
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
