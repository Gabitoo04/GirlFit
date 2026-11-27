const ProductoRepository = require("../repositories/productoRepository");
const { AppError, soloCampos } = require("../utils/errores");
const { conPrecioVigente, validarOferta, MAX_DESCUENTO_SOCIAS } = require("../utils/constantes");
const { monto, entero, textoLibre } = require("../utils/validar");
const { esImagenReal } = require("../utils/imagen");
const { MAX_FOTOS_PRODUCTO } = require("./fotosPublicasService");

const CAMPOS = ['nombre', 'presentacion', 'categoria', 'precio', 'precio_oferta', 'oferta_hasta', 'descuento_socias', 'stock', 'stock_minimo', 'estado', 'imagen', 'imagenes', 'descripcion', 'precios_presentacion'];

function validar(datos, esNuevo, precioActual, hastaActual = null) {
  validarOferta(datos, precioActual, AppError, hastaActual);
  if (esNuevo || datos.nombre !== undefined) {
    datos.nombre = require('../utils/validar').nombreCosa(datos.nombre, { campo: 'El nombre del producto', max: 150 });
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
  validarFotos(datos);
}

// Fotos: solo imágenes de verdad (PNG, JPG o WEBP en base64), hasta 8 y de 1.5 MB cada una. La web las sirve tal
// cual por su dirección (fotosPublicasService): nunca debe guardarse otra cosa.
const MAX_FOTO = 1.5 * 1024 * 1024;
function validarFoto(foto) {
  if (!/^data:image\/(png|jpe?g|webp);base64,/.test(foto) || !esImagenReal(foto)) throw new AppError('Cada foto del producto debe ser una imagen PNG, JPG o WEBP.');
  if (foto.length > MAX_FOTO) throw new AppError('Una foto del producto es muy pesada (máximo 1.5 MB).');
}
function validarFotos(datos) {
  if (datos.imagenes !== undefined && datos.imagenes !== null) {
    let lista = datos.imagenes;
    if (typeof lista === 'string') { try { lista = JSON.parse(lista); } catch (e) { throw new AppError('Fotos del producto inválidas.'); } }
    if (!Array.isArray(lista) || lista.some(f => typeof f !== 'string')) throw new AppError('Fotos del producto inválidas.');
    if (lista.length > MAX_FOTOS_PRODUCTO) throw new AppError(`Puedes subir hasta ${MAX_FOTOS_PRODUCTO} fotos por producto.`);
    lista.forEach(validarFoto);
    datos.imagenes = lista;
  }
  if (datos.imagen) validarFoto(String(datos.imagen));
  else if (datos.imagen !== undefined) datos.imagen = null;
}

// Categoría: una de siempre o una propia (Toallas, Shakers...). Si ya existe escrita distinto ("toallas"), se usa
// la que ya existe, para no tener dos categorías iguales en la tienda.
const claveCat = (t) => String(t || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
async function igualarCategoria(datos) {
  if (datos.categoria === undefined) return;
  const c = textoLibre(datos.categoria, { campo: 'La categoría', obligatorio: true, max: 40 }).replace(/\s+/g, ' ');
  if (c.length < 2) throw new AppError('Escribe el nombre de la categoría (por ejemplo, Toallas).');
  const [filas] = await require('../config/db').pool.query("SELECT DISTINCT categoria FROM productos WHERE estado <> 'Eliminado'");
  const existente = filas.map(f => f.categoria).find(x => claveCat(x) === claveCat(c));
  datos.categoria = existente || c;
}

class ProductoService {
  // Lista del panel: cada foto como dirección (/api/productos/:id/foto/:n, con caché), no en base64
  async getAll() {
    const fotos = require('./fotosPublicasService');
    const productos = await ProductoRepository.findAllSinFotos();
    return productos.map(p => {
      const { n_fotos, fotos_v, ...resto } = typeof p.toJSON === 'function' ? p.toJSON() : p;
      const imagenes = fotos.urlsProducto('', { id: resto.id, n_fotos, fotos_v }).map(u => u.replace('/api/publico/productos/', '/api/productos/'));
      return conPrecioVigente({ ...resto, imagen: imagenes[0] || null, imagenes });
    });
  }
  async getById(id) {
    return await ProductoRepository.findById(id);
  }
  async create(data) {
    const datos = soloCampos(data, CAMPOS);
    await igualarCategoria(datos);
    validar(datos, true);
    // Mismo nombre que uno eliminado: se reutiliza (borrado lógico, sin duplicar); con uno vivo, se avisa
    const reutilizar = require('../utils/reutilizar');
    await reutilizar.exigirNombreLibre('productos', datos.nombre, { que: 'un producto llamado' });
    const eliminado = await reutilizar.eliminadoConNombre('productos', datos.nombre);
    const producto = eliminado
      ? await ProductoRepository.update(eliminado, { precio_oferta: null, oferta_hasta: null, ...datos, estado: datos.estado || 'Activo' })
      : await ProductoRepository.create(datos);
    require('./stockService').revisar(); // nace con poco stock: avisa
    require('./finOfertasService').reprogramar(); // por si trae oferta con hora de fin
    return producto;
  }
  async update(id, data) {
    const datos = soloCampos(data, CAMPOS);
    const actual = await ProductoRepository.findById(id);
    if (datos.nombre !== undefined) await require('../utils/reutilizar').exigirNombreLibre('productos', String(datos.nombre), { excepto: id, que: 'un producto llamado' });
    await igualarCategoria(datos);
    // Las fotos que ya tenía llegan como su dirección: se cambian por la foto guardada
    if (actual) {
      const fotos = require('./fotosPublicasService');
      const guardadas = fotos.fotosDe(actual.imagen, actual.imagenes);
      if (Array.isArray(datos.imagenes)) datos.imagenes = fotos.resolverFotos(datos.imagenes, id, guardadas);
      if (typeof datos.imagen === 'string') datos.imagen = fotos.resolverFotos([datos.imagen], id, guardadas)[0];
    }
    validar(datos, false, actual ? actual.precio : undefined, actual ? actual.oferta_hasta : null);
    const producto = await ProductoRepository.update(id, datos);
    require('./stockService').revisar(); // repuesto (se vuelve a poder avisar) o bajó a mano
    require('./finOfertasService').reprogramar(); // la oferta pudo cambiar su hora de fin
    return producto;
  }
  async delete(id) {
    return await ProductoRepository.delete(id);
  }
}

module.exports = new ProductoService();
