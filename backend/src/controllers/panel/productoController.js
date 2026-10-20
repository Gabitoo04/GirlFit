const bitacoraService = require('../../services/bitacoraService');
const { diferencias } = require('../../services/bitacoraService');
const ProductoService = require('../../services/productoService');

const CAMPOS_AUDITADOS = ['nombre', 'presentacion', 'categoria', 'precio', 'stock', 'estado', 'descripcion'];
const auditoria = (id) => ({ modulo: 'productos', entidad: 'productos', entidad_id: id });

class ProductoController {
  async getAll(req, res, next) {
    try {
      res.json(await ProductoService.getAll());
    } catch (error) {
      next(error);
    }
  }
  async getById(req, res, next) {
    try {
      const record = await ProductoService.getById(req.params.id);
      if (record) res.json(record);
      else res.status(404).json({ error: 'Producto no encontrado' });
    } catch (error) {
      next(error);
    }
  }
  async create(req, res, next) {
    try {
      const record = await ProductoService.create(req.body);
      await bitacoraService.desdeReq(req, 'CREACION', `Creó el producto "${record.nombre}" (S/ ${record.precio}, stock ${record.stock})`, auditoria(record.id));
      res.status(201).json(record);
    } catch (error) {
      next(error);
    }
  }
  async update(req, res, next) {
    try {
      const antes = await ProductoService.getById(req.params.id);
      if (!antes) return res.status(404).json({ error: 'Producto no encontrado' });
      const datosAntes = antes.toJSON();
      const record = await ProductoService.update(req.params.id, req.body);
      const cambios = diferencias(datosAntes, record.toJSON(), CAMPOS_AUDITADOS);
      if (Object.keys(cambios).length) {
        await bitacoraService.desdeReq(req, 'MODIFICACION', `Editó el producto "${record.nombre}"`, { ...auditoria(record.id), detalle: cambios });
      }
      res.json(record);
    } catch (error) {
      next(error);
    }
  }
  async delete(req, res, next) {
    try {
      const record = await ProductoService.getById(req.params.id);
      if (!record) return res.status(404).json({ error: 'Producto no encontrado' });
      await ProductoService.delete(req.params.id);
      await bitacoraService.desdeReq(req, 'ELIMINACION', `Eliminó el producto "${record.nombre}"`, auditoria(record.id));
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new ProductoController();
