const ProductoRepository = require("../repositories/ProductoRepository");
const { AppError, soloCampos } = require("../utils/errores");

const CAMPOS = ['nombre', 'presentacion', 'categoria', 'precio', 'stock', 'estado', 'imagen', 'imagenes', 'descripcion', 'precios_presentacion'];

function validar(datos, esNuevo) {
  if (esNuevo && (!datos.nombre || !String(datos.nombre).trim())) throw new AppError('El nombre del producto es obligatorio.');
  if (datos.precio !== undefined) {
    const p = Number(datos.precio);
    if (!isFinite(p) || p < 0) throw new AppError('El precio no puede ser negativo.');
  }
  if (datos.stock !== undefined) {
    const s = Number(datos.stock);
    if (!Number.isInteger(s) || s < 0) throw new AppError('El stock debe ser un número entero mayor o igual a 0.');
  }
  if (datos.estado !== undefined && !['Activo', 'Inactivo'].includes(datos.estado)) throw new AppError('Estado inválido (para eliminar usa el botón Eliminar).');
}

class ProductoService {
  async getAll() {
    return await ProductoRepository.findAll();
  }
  async getById(id) {
    return await ProductoRepository.findById(id);
  }
  async create(data) {
    const datos = soloCampos(data, CAMPOS);
    validar(datos, true);
    return await ProductoRepository.create(datos);
  }
  async update(id, data) {
    const datos = soloCampos(data, CAMPOS);
    validar(datos, false);
    return await ProductoRepository.update(id, datos);
  }
  async delete(id) {
    return await ProductoRepository.delete(id);
  }
}

module.exports = new ProductoService();
