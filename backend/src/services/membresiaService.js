const MembresiaRepository = require("../repositories/membresiaRepository");
const { AppError, soloCampos } = require("../utils/errores");
const { leerPaginacion, respuesta } = require("../utils/paginacion");
const { Membresia, ClienteMembresia, Cliente } = require("../models");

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
  const plan = await Membresia.findOne({ where: { nombre: datos.tipo, estado: 'Activo' } });
  if (!plan) throw new AppError('Esa membresía no existe en el catálogo o ya no está a la venta.');
  datos.catalogo_id = plan.id;
}

// Una sola membresía activa por periodo: si se cruza con otra activa, se cambia o se renueva (no se crea otra)
async function sinCruce(clienteId, inicio, fin, excluirId = null) {
  const { Op } = require('sequelize');
  const where = {
    cliente_id: clienteId, estado: 'Activa', duplicada_de: null,
    fecha_inicio: { [Op.lte]: fin }, fecha_vencimiento: { [Op.gte]: inicio }
  };
  if (excluirId) where.id = { [Op.ne]: excluirId };
  const cruce = await ClienteMembresia.findOne({ where });
  if (cruce) throw new AppError(`Ya tiene "${cruce.tipo}" vigente en esas fechas (hasta el ${String(cruce.fecha_vencimiento).slice(0, 10).split('-').reverse().join('/')}). Usa "Cambiar membresía" o "Renovar".`);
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
    const { filas, total } = await MembresiaRepository.buscarPagina({ ...p, situacion: query.situacion ? String(query.situacion) : null });
    const r = respuesta(await conCongelamiento(filas), total, p);
    if (query.resumen === '1') r.conteo = await MembresiaRepository.conteoSituaciones(p);
    return r;
  }
  // Historial de membresías de una clienta (la lista muestra solo la principal)
  async historial(clienteId) {
    const id = parseInt(clienteId, 10);
    if (!(id > 0)) throw new AppError('Clienta inválida.');
    return MembresiaRepository.historialDe(id);
  }
  // Con los días de congelamiento que le quedan (el atajo "Congelar" de la ficha de Clientes los muestra)
  async getById(id) {
    const m = await MembresiaRepository.findById(id);
    if (!m) return null;
    const cupos = await require('./congelamientoService').cupoCongelamiento([m.id]);
    return { ...m.toJSON(), congelar: cupos.get(m.id) || null };
  }
  async create(data) {
    const datos = soloCampos(data, CAMPOS);
    if (!datos.cliente_id || !datos.tipo || !datos.fecha_inicio || !datos.fecha_vencimiento) {
      throw new AppError('Clienta, tipo y fechas son obligatorios.');
    }
    validar(datos);
    const clienta = await Cliente.findByPk(datos.cliente_id);
    if (!clienta || clienta.estado !== 'Activo') throw new AppError('La clienta no existe o no está activa.');
    await vincularCatalogo(datos);
    if ((datos.estado || 'Activa') === 'Activa') await sinCruce(datos.cliente_id, datos.fecha_inicio, datos.fecha_vencimiento);
    return await MembresiaRepository.create(datos);
  }
  // Devuelve { antes, membresia }
  async update(id, data) {
    const actual = await MembresiaRepository.findById(id);
    if (!actual) return null;
    const antes = actual.toJSON();
    const datos = soloCampos(data, CAMPOS.filter(c => c !== 'cliente_id')); // no se reasigna a otra clienta
    validar(datos, antes);
    // Cancelada (por baja o por anular su pago) no vuelve a Activa a mano: sería entrar sin pagar
    if (datos.estado === 'Activa' && antes.estado === 'Cancelada') {
      throw new AppError('Una membresía cancelada no se puede reactivar. Registra una renovación desde Pagos.');
    }
    if (datos.tipo === antes.tipo) delete datos.tipo; // sin cambio: no se exige que el plan siga a la venta
    await vincularCatalogo(datos);
    // Si queda activa con otras fechas, no puede cruzarse con otra activa de la misma clienta
    const estadoFinal = datos.estado ?? antes.estado;
    if (estadoFinal === 'Activa' && (datos.fecha_inicio !== undefined || datos.fecha_vencimiento !== undefined || datos.estado !== undefined)) {
      await sinCruce(antes.cliente_id, datos.fecha_inicio ?? antes.fecha_inicio, datos.fecha_vencimiento ?? antes.fecha_vencimiento, Number(id));
    }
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
