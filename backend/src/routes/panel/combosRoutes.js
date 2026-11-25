// Combos con descuento (Productos → Combos). Lo ven quienes manejan Productos o la Gestión de Tienda.
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const combos = require('../../services/combosService');
const bitacora = require('../../services/bitacoraService');

const auditoria = (id) => ({ modulo: 'productos', entidad: 'combos', entidad_id: id });
const json = (fn) => async (req, res, next) => { try { res.json(await fn(req)); } catch (e) { next(e); } };
const usuario = (req) => (req.session ? req.session.userId : null) || null;

router.get('/', json(() => combos.listar()));
router.post('/', json(async (req) => {
  const c = await combos.guardar(req.body, usuario(req));
  await bitacora.desdeReq(req, 'CREACION', `Creó el combo "${c.nombre}" (descuento S/ ${c.descuento.toFixed(2)})`, auditoria(c.id));
  return c;
}));
router.put('/:id', json(async (req) => {
  const c = await combos.guardar(req.body, usuario(req), Number(req.params.id));
  await bitacora.desdeReq(req, 'MODIFICACION', `Editó el combo "${c.nombre}" (descuento S/ ${c.descuento.toFixed(2)})`, auditoria(c.id));
  return c;
}));
// Activar / pausar
router.patch('/:id/estado', json(async (req) => {
  const estado = req.body && req.body.estado === 'Inactivo' ? 'Inactivo' : 'Activo';
  const c = await combos.cambiarEstado(req.params.id, estado);
  await bitacora.desdeReq(req, 'MODIFICACION', `${estado === 'Activo' ? 'Activó' : 'Pausó'} el combo "${c.nombre}"`, auditoria(c.id));
  return { id: c.id, estado };
}));
// Eliminar = borrado lógico
router.delete('/:id', json(async (req) => {
  const c = await combos.cambiarEstado(req.params.id, 'Eliminado');
  await bitacora.desdeReq(req, 'ELIMINACION', `Eliminó el combo "${c.nombre}"`, auditoria(c.id));
  return { success: true };
}));

module.exports = router;
