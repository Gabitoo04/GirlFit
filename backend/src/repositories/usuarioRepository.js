const { Usuario, sequelize } = require('../models');
const { Op } = require('sequelize');

class UsuarioRepository {
  async findAll() {
    return await Usuario.findAll({
      attributes: {
        exclude: ['password_hash'],
        include: [[sequelize.literal('(SELECT COUNT(*) FROM credenciales_huella_personal h WHERE h.usuario_id = `Usuario`.`id`)'), 'huellas']]
      },
      order: [['id', 'DESC']]
    });
  }

  async findById(id) {
    return await Usuario.findByPk(id, {
      attributes: { exclude: ['password_hash'] }
    });
  }

  async findByEmailWithPassword(correo) {
    return await Usuario.findOne({
      where: { correo, estado: 'Activo' }
    });
  }

  async findByEmail(correo) {
    return await Usuario.findOne({
      where: { correo },
      attributes: { exclude: ['password_hash'] }
    });
  }

  async create(data) {
    return await Usuario.create(data);
  }

  async update(id, data) {
    const usuario = await Usuario.findByPk(id);
    if (!usuario) return null;
    return await usuario.update(data);
  }

  async logicalDelete(id) {
    const usuario = await Usuario.findByPk(id);
    if (!usuario) return null;
    return await usuario.update({ estado: 'Eliminado' });
  }
}

module.exports = new UsuarioRepository();
