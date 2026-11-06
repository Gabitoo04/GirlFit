const MembresiaRepository = require("../repositories/membresiaRepository");
const { AppError, soloCampos } = require("../utils/errores");
const { leerPaginacion, respuesta } = require("../utils/paginacion");
const { Membresia, ClienteMembresia } = require("../models");

// Membresías vendidas (clientes_membresias). Para renovar con cobro usar renovacionService.
const CAMPOS = ['cliente_id', 'tipo', 'precio', 'fecha_inicio', 'fecha_vencimiento', 'estado', 'observaciones'];
const ESTADOS = ['Activa', 'Vencida', 'Cancelada'];

function validar(datos, actual = {}) {
  const inicio = datos.fecha_inicio ?? actual.fecha_inicio;
  const fin = datos.fecha_vencimiento ?? actual.fecha_vencimiento;
  const { fecha } = require('../utils/validar');
  if (datos.fecha_inicio !== undefined) fecha(datos.fecha_inicio, { campo: 'La fecha de inicio', tipo: 'hastaUnAnio' });
  if (datos.fecha_vencimiento !== undefined) fecha(datos.fecha_vencimiento, { campo: 'La fecha de vencimiento', tipo: 'vencimiento' });
  if (inicio && fin && String(fin) < String(inicio)) throw new AppError('La fecha de vencimiento no puede ser anterior a la de inicio.');
  if (datos.precio !== undefined) {
    const p = Number(datos.precio);
    if (!isFinite(p) || p < 0) throw new AppError('El precio no puede ser negativo.');
  }
  if (datos.estado !== undefined && !ESTADOS.includes(datos.estado)) throw new AppError('Estado de membresía inválido.');
}

// El "tipo" elegido debe existir en el catálogo: se guarda también su id (catalogo_id)
async function vincularCatalogo(datos) {
  if (datos.tipo === undefined) return;
  const plan = await Membresia.findOne({ where: { nombre: datos.tipo } });
  if (!plan) throw new AppError('Esa membresía no existe en el catálogo.');
  datos.catalogo_id = plan.id;
}

class MembresiaService {
  // Incluye el congelamiento vigente o programado de cada membresía (si lo tiene)
  // Con ?pagina=N devuelve una página { filas, total, pagina, paginas }; sin ella, todas
  async getAll(query = {}) {
    const p = leerPaginacion(query);
    const servicio = require('./congelamientoService');
    const congelamientos = await servicio.activosPorMembresia();
    // + cuántos días de congelamiento le quedan a cada una (según su membresía del catálogo)
    const conCongelamiento = async (lista) => {
      const cupos = await servicio.cupoCongelamiento(lista.map(m => m.id));
      return lista.map(m => ({ ...m.toJSON(), congelamiento: congelamientos.get(m.id) || null, congelar: cupos.get(m.id) || null }));
    };
    if (!p) return conCongelamiento(await MembresiaRepository.findAll());
    const { filas, total } = await MembresiaRepository.buscarPagina(p);
    return respuesta(await conCongelamiento(filas), total, p);
  }
  async getById(id) {
    return await MembresiaRepository.findById(id);
  }
  async create(data) {
    const datos = soloCampos(data, CAMPOS);
    if (!datos.cliente_id || !datos.tipo || !datos.fecha_inicio || !datos.fecha_vencimiento) {
      throw new AppError('Clienta, tipo y fechas son obligatorios.');
    }
    validar(datos);
    await vincularCatalogo(datos);
    // Una sola membresía por periodo: si se cruza con una activa, se cambia o se renueva (no se crea otra)
    if ((datos.estado || 'Activa') === 'Activa') {
      const { Op } = require('sequelize');
      const cruce = await ClienteMembresia.findOne({ where: {
        cliente_id: datos.cliente_id, estado: 'Activa', duplicada_de: null,
        fecha_inicio: { [Op.lte]: datos.fecha_vencimiento }, fecha_vencimiento: { [Op.gte]: datos.fecha_inicio }
      } });
      if (cruce) throw new AppError(`Ya tiene "${cruce.tipo}" vigente en esas fechas (hasta el ${String(cruce.fecha_vencimiento).slice(0, 10).split('-').reverse().join('/')}). Usa "Cambiar membresía" o "Renovar".`);
    }
    return await MembresiaRepository.create(datos);
  }
  // Devuelve { antes, membresia }
  async update(id, data) {
    const actual = await MembresiaRepository.findById(id);
    if (!actual) return null;
    const antes = actual.toJSON();
    const datos = soloCampos(data, CAMPOS.filter(c => c !== 'cliente_id')); // no se reasigna a otra clienta
    validar(datos, antes);
    await vincularCatalogo(datos);
    const membresia = await MembresiaRepository.update(id, datos);
    return { antes, membresia };
  }
  async delete(id) {
    return await MembresiaRepository.delete(id);
  }
  async getCatalogo() {
    return await MembresiaRepository.findAll();
  }
}

module.exports = new MembresiaService();
