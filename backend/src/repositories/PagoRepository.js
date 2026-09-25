const { Pago, Cliente } = require("../models");

class PagoRepository {
  async findAll() {
    const pagos = await Pago.findAll({
      include: [{ model: Cliente, attributes: ['id', 'nombre', 'correo'] }],
      order: [['fecha_pago', 'DESC']]
    });
    return pagos.map(p => {
      const obj = p.toJSON();
      obj.cliente_nombre = obj.Cliente?.nombre || null;
      obj.cliente_correo = obj.Cliente?.correo || null;
      return obj;
    });
  }
  async findById(id) {
    return await Pago.findByPk(id, {
      include: [{ model: Cliente }]
    });
  }
  async create(data) {
    return await Pago.create(data);
  }
  async update(id, data) {
    const record = await Pago.findByPk(id);
    if (record) {
      return await record.update(data);
    }
    return null;
  }
  async delete(id) {
    const record = await Pago.findByPk(id);
    if (record) {
      await record.destroy();
      return true;
    }
    return false;
  }
}

module.exports = new PagoRepository();
