const { Op } = require("sequelize");
const { Pago, Cliente } = require("../models");

class PagoRepository {
  aPlano(p) {
    const obj = p.toJSON();
    obj.cliente_nombre = obj.Cliente?.nombre || null;
    obj.cliente_dni = obj.Cliente?.documento || null;
    obj.cliente_correo = obj.Cliente?.correo || null;
    return obj;
  }

  async findAll() {
    const pagos = await Pago.findAll({
      include: [{ model: Cliente, attributes: ['id', 'nombre', 'correo', 'documento'] }],
      order: [['fecha_pago', 'DESC']]
    });
    return pagos.map(p => this.aPlano(p));
  }

  // Una página de pagos (búsqueda por clienta, DNI, comprobante, concepto, método o estado) y el total
  async buscarPagina({ like, q, porPagina, offset }) {
    const where = q ? { [Op.or]: [
      { '$Cliente.nombre$': { [Op.like]: like } }, { '$Cliente.documento$': { [Op.like]: like } },
      { comprobante: { [Op.like]: like } }, { concepto: { [Op.like]: like } },
      { metodo_pago: { [Op.like]: like } }, { estado: { [Op.like]: like } }
    ] } : {};
    const { rows, count } = await Pago.findAndCountAll({
      where, include: [{ model: Cliente, attributes: ['id', 'nombre', 'correo', 'documento'] }],
      order: [['fecha_pago', 'DESC'], ['id', 'DESC']], limit: porPagina, offset, subQuery: false, distinct: true
    });
    return { filas: rows.map(p => this.aPlano(p)), total: count };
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
