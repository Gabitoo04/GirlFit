const ProductoRepository = require("../repositories/productoRepository");
const { AppError, soloCampos } = require("../utils/errores");
const { conPrecioVigente, validarOferta, MAX_DESCUENTO_SOCIAS } = require("../utils/constantes");
const { monto, entero } = require("../utils/validar");

const CAMPOS = ['nombre', 'presentacion', 'categoria', 'precio', 'precio_oferta', 'oferta_hasta', 'descuento_socias', 'stock', 'stock_minimo', 'estado', 'imagen', 'imagenes', 'descripcion', 'precios_presentacion'];

function validar(datos, esNuevo, precioActual) {
  validarOferta(datos, precioActual, AppError);
  if (esNuevo && (!datos.nombre || !String(datos.nombre).trim())) throw new AppError('El nombre del producto es obligatorio.');
  if (datos.nombre !== undefined) {
    datos.nombre = String(datos.nombre).trim().replace(/\s+/g, ' ');
    if (!datos.nombre) throw new AppError('El nombre del producto es obligatorio.');
    if (datos.nombre.length > 150) throw new AppError('El nombre del producto no puede pasar de 150 caracteres.');
  }
  if (datos.precio !== undefined) datos.precio = monto(datos.precio, { campo: 'El precio', max: 100000 });
  if (datos.precios_presentacion !== undefined && datos.precios_presentacion !== null) {
    let pres = datos.precios_presentacion;
    if (typeof pres === 'string') { try { pres = JSON.parse(pres); } catch (e) { throw new AppError('Precios por presentación inválidos.'); } }
    if (typeof pres !== 'object' || Array.isArray(pres)) throw new AppError('Precios por presentación inválidos.');
    for (const [nombre, precio] of Object.entries(pres)) {
      if (!String(nombre).trim() || String(nombre).length > 60) throw new AppError('Cada presentación necesita un nombre (máx. 60 caracteres).');
      monto(precio, { campo: `El precio de la presentación "${nombre}"`, max: 100000 });
    }
  }
  // % para socias (pedido del docente): de 0 a 15 como máximo
  if (datos.descuento_socias !== undefined) datos.descuento_socias = entero(datos.descuento_socias, { campo: 'El descuento para socias', min: 0, max: MAX_DESCUENTO_SOCIAS, porDefecto: 0 });
  if (datos.stock !== undefined) datos.stock = entero(datos.stock, { campo: 'El stock', min: 0, max: 99999 });
  if (datos.stock_minimo !== undefined && datos.stock_minimo !== '') datos.stock_minimo = entero(datos.stock_minimo, { campo: 'El stock mínimo', min: 0, max: 9999 });
  else delete datos.stock_minimo;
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
    const producto = await ProductoRepository.create(datos);
    require('./stockService').revisar(); // nace con poco stock: avisa
    return producto;
  }
  async update(id, data) {
    const datos = soloCampos(data, CAMPOS);
    const actual = await ProductoRepository.findById(id);
    validar(datos, false, actual ? actual.precio : undefined);
    const producto = await ProductoRepository.update(id, datos);
    require('./stockService').revisar(); // repuesto (se vuelve a poder avisar) o bajó a mano
    return producto;
  }
  async delete(id) {
    return await ProductoRepository.delete(id);
  }
}

module.exports = new ProductoService();
