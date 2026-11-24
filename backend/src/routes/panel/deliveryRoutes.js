// Módulo Delivery del panel (permiso: opción "delivery"; se valida al montar el router en app.js)
//   Pedidos: asignar repartidor, marcar listo, enviar con alguien de fuera, entregar (contraentrega: cómo pagó)
//   Repartidores: corregir datos, activar/desactivar, reiniciar PIN (otro PIN temporal al azar), eliminar (borrado lógico)
//   Postulaciones: las del formulario de la web; aceptar crea el repartidor
//   Configuración: costo del envío y desde cuánto es gratis. QR del portal del repartidor.
const express = require('express');
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const repartidores = require('../../services/repartidorService');
const delivery = require('../../services/deliveryService');
const bitacora = require('../../services/bitacoraService');
const { json, manejar } = require('../../utils/controlador');

const anotar = (req, accion, texto, entidad, id) => bitacora.desdeReq(req, accion, texto, { modulo: 'delivery', entidad, entidad_id: id });
const enviarFoto = (buscar) => manejar(async (req, res) => {
  const foto = await buscar(req.params.id);
  if (!foto) return res.status(404).end();
  res.set('Cache-Control', 'private, max-age=86400').type('jpeg').send(foto);
});

// ---------- Pedidos ----------
router.get('/pedidos', json(() => repartidores.pedidosPanel()));
router.get('/entregados', json((req) => repartidores.entregadosDelDia(req.query.fecha)));
router.post('/pedidos/:id/asignar', json(async (req, body) => {
  const r = await repartidores.asignar(req.params.id, body.repartidor_id ? Number(body.repartidor_id) : null);
  await anotar(req, 'MODIFICACION', r.repartidor ? `Asignó el pedido #${r.id} a ${r.repartidor}` : `Quitó el repartidor del pedido #${r.id}`, 'ventas', r.id);
  return r;
}));
router.post('/pedidos/:id/listo', json(async (req, body) => {
  const r = await repartidores.marcarListo(req.params.id, req.session.userId, body.listo !== false);
  await anotar(req, 'MODIFICACION', r.listo ? `Marcó listo el pedido #${r.id}` : `Volvió a "en espera" el pedido #${r.id}`, 'ventas', r.id);
  return r;
}));
// Con alguien que no es repartidor del gimnasio (mototaxi, aplicativo...): se escribe quién lo lleva
router.post('/pedidos/:id/enviar', json(async (req, body) => {
  const r = await delivery.enviar(req.params.id, body.repartidor, req.session.userId);
  await anotar(req, 'MODIFICACION', `Envió el pedido #${r.id} con ${r.repartidor}`, 'ventas', r.id);
  return r;
}));
router.post('/pedidos/:id/entregar', json(async (req, body) => {
  const r = await delivery.entregar(req.params.id, req.session.userId, { metodo_pago: body.metodo_pago, operacion: body.operacion, partes: body.partes });
  await anotar(req, 'MODIFICACION', `Entregó el pedido #${r.id}${body.metodo_pago ? ` (cobrado al recibir en ${body.metodo_pago})` : ''}`, 'ventas', r.id);
  return r;
}));

router.get('/pedidos/:id/foto-entrega', enviarFoto((id) => delivery.fotoEntrega(id)));

// ---------- Rendiciones: el efectivo que cobró cada repartidor y entrega en recepción ----------
const rendiciones = require('../../services/rendicionService');
router.get('/rendiciones/pendientes', json(() => rendiciones.pendientes()));
router.get('/rendiciones/pendientes/:id', json((req) => rendiciones.pendienteDe(req.params.id)));
router.get('/rendiciones/historial', json((req) => rendiciones.historial({ desde: req.query.desde, hasta: req.query.hasta, repartidor_id: req.query.repartidor_id })));
router.get('/rendiciones/dia', json((req) => rendiciones.dia(req.query.repartidor_id, req.query.fecha)));
router.get('/rendiciones/:id', json((req) => rendiciones.detalle(req.params.id)));
router.post('/rendiciones/:id/recibir', json(async (req, body) => {
  const r = await rendiciones.rendir(req.params.id, body, req.session.userId);
  const dif = r.diferencia ? ` (${r.diferencia < 0 ? 'faltaron' : 'sobraron'} S/ ${Math.abs(r.diferencia).toFixed(2)})` : '';
  await anotar(req, 'RENDICION', `Recibió la rendición de ${r.repartidor}: ${r.pedidos} pedido(s), efectivo S/ ${r.recibido.toFixed(2)}${r.yape_recibido ? ` + Yape/Plin S/ ${r.yape_recibido.toFixed(2)}` : ''} de S/ ${r.efectivo.toFixed(2)}${dif}; cobrado por Yape/Plin S/ ${r.yape_plin.toFixed(2)}, tarjeta S/ ${r.tarjeta.toFixed(2)}`, 'rendiciones_repartidor', r.id);
  return r;
}));

// ---------- Repartidores ----------
router.get('/repartidores', json(() => repartidores.listar()));
// Agregar un repartidor desde el panel (sin postulación): queda con un PIN temporal que se le entrega en persona
router.post('/repartidores', json(async (req, body) => {
  const r = await repartidores.crear(body, req.session.userId);
  await anotar(req, 'CREACION', `Agregó al repartidor ${r.nombre} desde el panel`, 'repartidores', r.id);
  return r;
}));
router.get('/repartidores/:id/foto', enviarFoto(repartidores.foto));
// Historial de un repartidor (sin entrar a su portal): resumen, entregas por día y pedidos del período
router.get('/repartidores/:id/historial', json((req) => require('../../services/rendicionService').historialRepartidor(req.params.id,
  { desde: req.query.desde, hasta: req.query.hasta, pagina: req.query.pagina, buscar: req.query.buscar })));
router.put('/repartidores/:id', json(async (req, body) => {
  const r = await repartidores.actualizar(req.params.id, body);
  await anotar(req, 'MODIFICACION', `Editó al repartidor ${r.nombre} (${r.estado})`, 'repartidores', r.id);
  return r;
}));
router.post('/repartidores/:id/pin', json(async (req) => {
  const r = await repartidores.reiniciarPin(req.params.id);
  await anotar(req, 'MODIFICACION', `Reinició el PIN del repartidor ${r.nombre}`, 'repartidores', r.id);
  return r;
}));
router.delete('/repartidores/:id', json(async (req) => {
  const r = await repartidores.eliminar(req.params.id);
  await anotar(req, 'ELIMINACION', `Eliminó al repartidor ${r.nombre}`, 'repartidores', r.id);
  return { success: true };
}));

// ---------- Postulaciones ----------
router.get('/postulaciones', json((req) => repartidores.postulaciones({ estado: req.query.estado })));
router.get('/postulaciones/:id/foto', enviarFoto(repartidores.fotoPostulacion));
router.post('/postulaciones/:id/aceptar', json(async (req) => {
  const r = await repartidores.aceptar(req.params.id, req.session.userId);
  await anotar(req, 'CREACION', `Aceptó la postulación de ${r.nombre}: ya es repartidor`, 'repartidores', r.id);
  return r;
}));
router.post('/postulaciones/:id/rechazar', json(async (req, body) => {
  const r = await repartidores.rechazar(req.params.id, body.motivo, req.session.userId);
  await anotar(req, 'MODIFICACION', `Rechazó la postulación de ${r.nombre}${body.motivo ? `: ${body.motivo}` : ''}`, 'postulaciones_repartidor', r.id);
  return r;
}));

// ---------- Configuración y QR del portal ----------
router.get('/config', json(() => delivery.config()));
router.put('/config', json(async (req, body) => {
  const c = delivery.guardarConfig(body);
  await anotar(req, 'MODIFICACION', `Cambió el delivery: ${c.activo ? 'activo' : 'apagado'}, S/ ${c.costo.toFixed(2)}${c.gratis_desde !== null ? `, gratis desde S/ ${c.gratis_desde.toFixed(2)}` : ''}; distritos: ${c.distritos.map(d => c.costos_distrito[d] !== undefined ? `${d} (S/ ${c.costos_distrito[d].toFixed(2)})` : d).join(', ')}`, null, null);
  return c;
}));
// QR que abre el portal del repartidor en su celular (la dirección con la que se abrió el panel: laptop, IP o túnel)
router.get('/qr', manejar(async (req, res) => {
  const url = `${req.protocol}://${req.get('host')}/repartidor`;
  const png = await require('qrcode').toBuffer(url, { width: 360, margin: 2, color: { dark: '#2E2E2E', light: '#FFFFFF' } });
  res.set('Cache-Control', 'no-store').set('X-Portal-Url', url).type('png').send(png);
}));

module.exports = router;
