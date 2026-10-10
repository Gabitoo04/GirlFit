// Acceso a datos de clientas (Sequelize + consultas puntuales)
const { Op } = require('sequelize');
const { Cliente } = require('../models');
const { pool } = require('../config/db');

class ClienteRepository {
  async findAll() {
    return await Cliente.findAll({ where: { estado: { [Op.ne]: 'Eliminado' } }, order: [['id', 'DESC']] });
  }

  // Una página de clientas (búsqueda por DNI, nombre, celular o correo) y el total
  async buscarPagina({ like, q, porPagina, offset }) {
    const where = { estado: { [Op.ne]: 'Eliminado' } };
    if (q) where[Op.or] = ['documento', 'nombre', 'telefono', 'correo'].map(c => ({ [c]: { [Op.like]: like } }));
    const { rows, count } = await Cliente.findAndCountAll({ where, order: [['id', 'DESC']], limit: porPagina, offset });
    return { filas: rows, total: count };
  }

  async findById(id) {
    return await Cliente.findByPk(id);
  }

  // Solo compara los campos informados: { correo: null } sería "correo IS NULL" y encontraría a cualquiera sin correo
  async findByDocumentoOrCorreo(documento, correo, excluirId = null) {
    const criterios = [];
    if (documento) criterios.push({ documento });
    if (correo) criterios.push({ correo });
    if (criterios.length === 0) return null;
    const where = { [Op.or]: criterios };
    if (excluirId) where.id = { [Op.ne]: excluirId };
    return await Cliente.findOne({ where });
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

  // Cantidad de patrones faciales (del modelo activo y de modelos anteriores) y de huellas por clienta
  async conteosBiometria(modeloActivo) {
    const [patrones] = await pool.execute(
      'SELECT cliente_id, SUM(modelo = ?) AS actuales, SUM(modelo <> ?) AS antiguos FROM patrones_faciales GROUP BY cliente_id',
      [modeloActivo, modeloActivo]);
    const [huellas] = await pool.execute('SELECT cliente_id, COUNT(*) AS c FROM credenciales_huella_clientes GROUP BY cliente_id');
    return { patrones, huellas };
  }

  // Cancela las membresías activas de una clienta; devuelve las que estaban activas
  async cancelarMembresiasActivas(clienteId, motivo) {
    const [activas] = await pool.query("SELECT id, tipo FROM clientes_membresias WHERE cliente_id = ? AND estado = 'Activa'", [clienteId]);
    if (activas.length) {
      await pool.query(
        "UPDATE clientes_membresias SET estado = 'Cancelada', observaciones = CONCAT(IFNULL(CONCAT(observaciones, ' | '), ''), ?) WHERE cliente_id = ? AND estado = 'Activa'",
        [motivo, clienteId]);
    }
    return activas;
  }
}

module.exports = new ClienteRepository();
