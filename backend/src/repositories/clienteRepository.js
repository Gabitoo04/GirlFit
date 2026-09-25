const { Cliente } = require('../models');

class ClienteRepository {
  async findAll() {
    return await Cliente.findAll({
      order: [['id', 'DESC']]
    });
  }

  async findById(id) {
    return await Cliente.findByPk(id);
  }

  async findByDocumentoOrCorreo(documento, correo) {
    const { Op } = require('sequelize');
    return await Cliente.findOne({
      where: {
        [Op.or]: [
          { documento: documento || null },
          { correo: correo || null }
        ]
      }
    });
  }

  async create(data) {
    return await Cliente.create(data);
  }

  async update(id, data) {
    const cliente = await this.findById(id);
    if (!cliente) return null;
    return await cliente.update(data);
  }

  async logicalDelete(id) {
    const cliente = await this.findById(id);
    if (!cliente) return null;
    return await cliente.update({ estado: 'Eliminado' });
  }
}

module.exports = new ClienteRepository();
