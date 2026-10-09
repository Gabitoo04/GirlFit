const { Pago, Cliente } = require("../models");

class PagoRepository {
  async findAll() {
    const pagos = await Pago.findAll({
      include: [{ model: Cliente, attributes: ['id', 'nombre', 'correo', 'documento'] }],
      order: [['fecha_pago', 'DESC']]
    });
    return pagos.map(p => {
      const obj = p.toJSON();
      obj.cliente_nombre = obj.Cliente?.nombre || null;
      obj.cliente_dni = obj.Cliente?.documento || null;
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
    const pago = await Pago.create(data);
    if (!pago.comprobante) {
      const nv = 'NV-' + String(pago.id).padStart(6, '0');
      await pago.update({ comprobante: nv });
    }
    return pago;
  }
  // La edición y la anulación viven en PagoService (con reglas de negocio); los pagos no se borran.
}

module.exports = new PagoRepository();
