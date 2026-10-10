const ProductoRepository = require("../repositories/productoRepository");
const { AppError, soloCampos } = require("../utils/errores");
const { conPrecioVigente, validarOferta } = require("../utils/constantes");

const CAMPOS = ['nombre', 'presentacion', 'categoria', 'precio', 'precio_oferta', 'oferta_hasta', 'stock', 'estado', 'imagen', 'imagenes', 'descripcion', 'precios_presentacion'];

function validar(datos, esNuevo, precioActual) {
  validarOferta(datos, precioActual, AppError);
  if (esNuevo && (!datos.nombre || !String(datos.nombre).trim())) throw new AppError('El nombre del producto es obligatorio.');
  if (datos.nombre !== undefined) {
    datos.nombre = String(datos.nombre).trim().replace(/\s+/g, ' ');
    if (!datos.nombre) throw new AppError('El nombre del producto es obligatorio.');
    if (datos.nombre.length > 150) throw new AppError('El nombre del producto no puede pasar de 150 caracteres.');
  }
  if (datos.precio !== undefined) {
    const p = Number(datos.precio);
    if (!isFinite(p) || p <= 0) throw new AppError('El precio debe ser mayor a 0.');
    if (p > 100000) throw new AppError('Revisa el precio: es demasiado alto.');
  }
  if (datos.precios_presentacion !== undefined && datos.precios_presentacion !== null) {
    let pres = datos.precios_presentacion;
    if (typeof pres === 'string') { try { pres = JSON.parse(pres); } catch (e) { throw new AppError('Precios por presentación inválidos.'); } }
    if (typeof pres !== 'object' || Array.isArray(pres)) throw new AppError('Precios por presentación inválidos.');
    for (const [nombre, precio] of Object.entries(pres)) {
      if (!String(nombre).trim() || String(nombre).length > 60) throw new AppError('Cada presentación necesita un nombre (máx. 60 caracteres).');
      if (!isFinite(Number(precio)) || Number(precio) <= 0) throw new AppError(`El precio de la presentación "${nombre}" debe ser mayor a 0.`);
    }
  }
  if (datos.stock !== undefined) {
    const s = Number(datos.stock);
    if (!Number.isInteger(s) || s < 0) throw new AppError('El stock debe ser un número entero mayor o igual a 0.');
  }
  if (datos.estado !== undefined && !['Activo', 'Inactivo'].includes(datos.estado)) throw new AppError('Estado inválido (para eliminar usa el botón Eliminar).');
}

class ProductoService {
  async getAll() {
    const productos = await ProductoRepository.findAll();
    return productos.map(p => conPrecioVigente(typeof p.toJSON === 'function' ? p.toJSON() : p));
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
    const actual = await ProductoRepository.findById(id);
    validar(datos, false, actual ? actual.precio : undefined);
    return await ProductoRepository.update(id, datos);
  }
  async delete(id) {
    return await ProductoRepository.delete(id);
  }
}

module.exports = new ProductoService();
