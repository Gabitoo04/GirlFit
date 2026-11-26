// Comunidad: "Trae a tu amiga" (invitaciones y días de regalo), rachas y retos (premios y su canje en recepción).
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const { requireOpcion } = require('../../middlewares/authMiddleware');
const referidos = require('../../services/referidosService');
const retos = require('../../services/retosService');
const bitacora = require('../../services/bitacoraService');

const json = (fn) => async (req, res, next) => { try { res.json(await fn(req)); } catch (e) { next(e); } };
const auditoria = (entidad, id) => ({ modulo: 'comunidad', entidad, entidad_id: id });
const solo = requireOpcion('comunidad');

// Inscripción en recepción: de quién es el código de amiga que dicta la nueva clienta
router.get('/amiga/:codigo', requireOpcion('inscripcion', 'comunidad'), json(async (req) => {
  const d = await referidos.duenaDe(req.params.codigo);
  if (!d) { const e = new Error('Ese código de amiga no existe.'); e.status = 404; throw e; }
  return { ...d, dias_amiga: referidos.config().dias_amiga, activo: referidos.config().activo };
}));

// ---------- Trae a tu amiga ----------
router.get('/referidos', solo, json(() => referidos.listar()));
router.put('/referidos/config', solo, json(async (req) => {
  const c = referidos.guardarConfig(req.body || {});
  await bitacora.desdeReq(req, 'MODIFICACION', `Configuró "Trae a tu amiga": ${c.activo ? `${c.dias_invita} días a quien invita y ${c.dias_amiga} a la amiga` : 'pausado'}`, auditoria('referidos', null));
  return c;
}));

// ---------- Rachas y retos ----------
router.get('/retos', solo, json(async () => ({ retos: await retos.listarRetos(), config: retos.config(), ranking: await retos.ranking(), tipos: retos.TIPOS })));
router.put('/retos/config', solo, json(async (req) => {
  const c = retos.guardarConfig(req.body || {});
  await bitacora.desdeReq(req, 'MODIFICACION', `La racha ahora cuenta semanas con ${c.visitas_semana} visitas o más`, auditoria('retos', null));
  return c;
}));
router.post('/retos', solo, json(async (req) => {
  const r = await retos.guardarReto(req.body || {});
  await bitacora.desdeReq(req, 'CREACION', `Creó el reto "${r.nombre}" (premio: ${r.premio})`, auditoria('retos', r.id));
  return r;
}));
router.put('/retos/:id', solo, json(async (req) => {
  const r = await retos.guardarReto(req.body || {}, Number(req.params.id));
  await bitacora.desdeReq(req, 'MODIFICACION', `Editó el reto "${r.nombre}" (premio: ${r.premio})`, auditoria('retos', r.id));
  return r;
}));
router.patch('/retos/:id/estado', solo, json(async (req) => {
  const estado = req.body && req.body.estado === 'Inactivo' ? 'Inactivo' : 'Activo';
  const r = await retos.estadoReto(req.params.id, estado);
  await bitacora.desdeReq(req, 'MODIFICACION', `${estado === 'Activo' ? 'Activó' : 'Pausó'} el reto "${r.nombre}"`, auditoria('retos', r.id));
  return { id: r.id, estado };
}));
router.delete('/retos/:id', solo, json(async (req) => {
  const r = await retos.estadoReto(req.params.id, 'Eliminado'); // borrado lógico: los cupones ya ganados siguen
  await bitacora.desdeReq(req, 'ELIMINACION', `Eliminó el reto "${r.nombre}"`, auditoria('retos', r.id));
  return { success: true };
}));
router.get('/premios', solo, json((req) => retos.premios({ estado: req.query.estado })));
router.post('/premios/canjear', solo, json(async (req) => {
  const r = await retos.canjear(req.body && req.body.codigo, req.session.userId);
  await bitacora.desdeReq(req, 'MODIFICACION', `Entregó el premio "${r.premio}" a ${r.cliente}`, auditoria('premios_ganados', null));
  return r;
}));

// ---------- Pase de invitada ----------
const pases = require('../../services/pasesService');
router.get('/pases', solo, json((req) => pases.listar({ q: req.query.q })));
router.post('/pases/:id/usar', solo, json(async (req) => {
  const r = await pases.usar(req.params.id, req.session.userId);
  await bitacora.desdeReq(req, 'MODIFICACION', `Registró el ingreso de la invitada ${r.nombre} (pase de un día)`, auditoria('pases_invitada', r.id));
  return r;
}));
router.put('/pases/config', solo, json(async (req) => {
  const c = pases.guardarConfig(req.body || {});
  await bitacora.desdeReq(req, 'MODIFICACION', `Configuró el pase de invitada: ${c.activo ? `descuento de S/ ${c.descuento.toFixed(2)} para inscribirse` : 'pausado'}`, auditoria('pases_invitada', null));
  return c;
}));
// Inscripción en recepción: ¿este DNI tiene descuento de invitada?
router.get('/pases/oferta/:dni', requireOpcion('inscripcion', 'comunidad'), json(async (req) => ({ oferta: await pases.ofertaPara(String(req.params.dni || '').replace(/\D/g, '').slice(0, 12)) })));

module.exports = router;
