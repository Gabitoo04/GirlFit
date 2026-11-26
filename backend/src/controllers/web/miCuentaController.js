// "Mi cuenta" de las clientas y de los apoderados de menores: ingresar con contraseña, crearla con el código del
// correo, ver resúmenes y salir
const miCuenta = require('../../services/miCuentaService');
const dispositivo = require('../../services/dispositivoMiCuentaService');
const { manejar: manejarBase } = require('../../utils/controlador');

// Antes de cada acción: si este celular eligió "mantener mi sesión", se recuperan sus cuentas
// Después: si a una de sus cuentas la dieron de baja o la reactivaron, la sesión se cierra y debe volver a ingresar
const manejar = (fn) => manejarBase(async (req, res) => {
  await dispositivo.restaurar(req, res, miCuenta.cuentasDe);
  const ids = req.session.cuentas;
  if (ids && ids.length && !(await miCuenta.sesionVigente(ids, req.session.cuentasDesde))) {
    delete req.session.cuentas;
    delete req.session.cuentasDesde;
    await dispositivo.olvidar(req, res);
    return res.status(401).json({ error: 'Tu sesión terminó. Vuelve a ingresar con tu DNI y contraseña.' });
  }
  return fn(req, res);
});

// Resumen de una de las cuentas permitidas (la primera si no se indica) y la lista para cambiar entre ellas
async function responder(req, res, id) {
  const ids = req.session.cuentas || [];
  const actual = id ? Number(id) : ids[0];
  if (!ids.includes(actual)) return res.status(ids.length ? 403 : 401).json({ error: ids.length ? 'No tienes acceso a esa cuenta.' : 'Ingresa con tu documento para ver tu cuenta.' });
  // La app del celular recibe su token una sola vez, al ingresar (lo guarda cifrado en el teléfono)
  res.json({ ...(await miCuenta.resumen(actual)), perfil: await require('../../services/perfilClientaService').perfil(actual), cuentas: await miCuenta.cuentas(ids), ...(req.tokenApp ? { token: req.tokenApp } : {}), ...(req.cuentaRecuperada ? { cuenta_recuperada: true } : {}) });
}

// Cuenta sobre la que se actúa: una de las de la sesión (la primera si no se indica); null si no puede
function permitida(req, id) {
  const ids = req.session.cuentas || [];
  const elegida = id ? Number(id) : ids[0];
  return ids.includes(elegida) ? elegida : null;
}

// Abre la sesión con las cuentas permitidas. Sesión nueva (evita reutilizar un id de sesión previo); si en este
// navegador hay personal conectado al sistema, se conserva su sesión y solo se agrega la de "Mi cuenta".
async function entrar(req, res, { documento, ids, recuperada }) {
  // documento: de quien ingresó (para eliminar su cuenta desde Mi perfil)
  const poner = () => { req.session.cuentas = ids; req.session.cuentasDesde = Date.now(); req.session.documentoMiCuenta = documento; }; // express-session la guarda al responder
  if (req.session.userId) poner();
  else await new Promise((ok, mal) => req.session.regenerate((e) => (e ? mal(e) : (poner(), ok()))));
  const b = req.body || {};
  if (b.recordar === true || b.app === true) {
    const token = await dispositivo.recordar(req, res, { documento, contacto: String(b.usuario || documento) });
    if (b.app === true) req.tokenApp = token;
  }
  if (recuperada) req.cuentaRecuperada = true;
  await responder(req, res);
}

module.exports = {
  codigo: manejar(async (req, res) => res.json(await miCuenta.solicitarCodigo(req.body || {}, req.ip))),

  // DNI o correo + contraseña
  ingresar: manejar(async (req, res) => entrar(req, res, await miCuenta.ingresar(req.body || {}))),
  // Primera vez u olvidó su contraseña: con el código del correo la crea y entra
  clave: manejar(async (req, res) => entrar(req, res, await miCuenta.crearClave(req.body || {}))),

  resumen: manejar(async (req, res) => responder(req, res, req.query.cliente)),
  // ¿Hay sesión abierta? Nombre para la barra de la web (sin datos de la cuenta)
  sesion: manejar(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const ids = req.session.cuentas || [];
    if (!ids.length) return res.status(401).json({ error: 'Sin sesión.' });
    res.json(await miCuenta.sesion(ids));
  }),

  // Clases de los próximos días con el estado de la reserva de esa cuenta
  clases: manejar(async (req, res) => {
    const id = permitida(req, req.query.cliente);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento para reservar.' });
    res.json(await require('../../services/clasesService').sesiones({ clienteId: id }));
  }),
  reservar: manejar(async (req, res) => {
    const id = permitida(req, req.body && req.body.cliente_id);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento para reservar.' });
    res.json(await require('../../services/clasesService').reservar(id, req.body || {}));
  }),
  cancelarReserva: manejar(async (req, res) => {
    const id = permitida(req, req.body && req.body.cliente_id);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento para reservar.' });
    res.json(await require('../../services/clasesService').cancelar(id, req.params.id));
  }),

  // Progreso: entrenamientos marcados por la clienta
  progreso: manejar(async (req, res) => {
    const id = permitida(req, req.query.cliente);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    res.json(await require('../../services/progresoService').resumen(id));
  }),
  marcarEntrenamiento: manejar(async (req, res) => {
    const id = permitida(req, req.body && req.body.cliente_id);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    res.json(await require('../../services/progresoService').marcar(id, req.body || {}));
  }),
  deshacerEntrenamiento: manejar(async (req, res) => {
    const id = permitida(req, req.body && req.body.cliente_id);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    res.json(await require('../../services/progresoService').deshacer(id));
  }),

  // Asistencias por periodo (semana, mes, mes_pasado, todo), de a 5 con "Ver más"
  asistencias: manejar(async (req, res) => {
    const id = permitida(req, req.query.cliente);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    res.json(await miCuenta.historialAsistencias(id, { periodo: req.query.periodo, desde: req.query.desde, cantidad: req.query.cantidad }));
  }),

  // Historial de pagos (10 por página)
  // Pedidos de la tienda (recojo o delivery) con su seguimiento: Por enviar -> En camino -> Entregado
  pedidos: manejar(async (req, res) => {
    const id = permitida(req, req.query.cliente);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    res.json(await require('../../services/deliveryService').pedidosDeClienta(id));
  }),
  // Comunidad: su código de "Trae a tu amiga" (con el enlace para compartir), su racha, los retos y sus cupones
  comunidad: manejar(async (req, res) => {
    const id = permitida(req, req.query.cliente);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    const base = require('../../services/fotosPublicasService').baseDe(req) || `${req.protocol}://${req.get('host')}`;
    res.json({ amigas: await require('../../services/referidosService').deClienta(id, base), ...(await require('../../services/retosService').deClienta(id)) });
  }),
  // Rutina según su ciclo: fase de hoy y sugerencias. Datos de salud: solo de su sesión (el panel no los ve)
  ciclo: manejar(async (req, res) => {
    const id = permitida(req, req.query.cliente);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    res.json(await require('../../services/cicloService').deClienta(id));
  }),
  guardarCiclo: manejar(async (req, res) => {
    const id = permitida(req, req.body && req.body.cliente_id);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    res.json(await require('../../services/cicloService').guardar(id, req.body || {}));
  }),
  registrarPeriodo: manejar(async (req, res) => {
    const id = permitida(req, req.body && req.body.cliente_id);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    res.json(await require('../../services/cicloService').registrarInicio(id, req.body && req.body.fecha));
  }),
  quitarPeriodo: manejar(async (req, res) => {
    const id = permitida(req, req.body && req.body.cliente_id);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    res.json(await require('../../services/cicloService').quitarInicio(id, req.body && req.body.fecha));
  }),
  borrarCiclo: manejar(async (req, res) => {
    const id = permitida(req, req.body && req.body.cliente_id);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    res.json(await require('../../services/cicloService').borrar(id));
  }),
  // Rutinas propias: la socia arma las suyas (desde cero o con una plantilla del gimnasio), aparte de la de su entrenadora
  rutinasPropias: manejar(async (req, res) => {
    const id = permitida(req, req.query.cliente);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    res.json(await require('../../services/rutinasPropiasService').listar(id));
  }),
  plantillasRutina: manejar(async (req, res) => {
    if (!permitida(req)) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    res.json(await require('../../services/rutinasPropiasService').plantillas());
  }),
  crearRutinaPropia: manejar(async (req, res) => {
    const b = req.body || {};
    const id = permitida(req, b.cliente_id);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    res.json(await require('../../services/rutinasPropiasService').crear(id, b));
  }),
  guardarRutinaPropia: manejar(async (req, res) => {
    const b = req.body || {};
    const id = permitida(req, b.cliente_id);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    res.json(await require('../../services/rutinasPropiasService').guardar(id, req.params.id, b));
  }),
  eliminarRutinaPropia: manejar(async (req, res) => {
    const b = req.body || {};
    const id = permitida(req, b.cliente_id);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    res.json(await require('../../services/rutinasPropiasService').eliminar(id, req.params.id));
  }),
  // Fotos de progreso: privadas, solo de la socia (la entrenadora no las ve). La foto llega como imagen sin envolver.
  fotosProgreso: manejar(async (req, res) => {
    const id = permitida(req, req.query.cliente);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    res.set('Cache-Control', 'no-store');
    res.json(await require('../../services/fotosProgresoService').listar(id));
  }),
  // ---------- Mi perfil: paleta, foto y eliminar la cuenta ----------
  guardarPaleta: manejar(async (req, res) => {
    const id = permitida(req, req.query.cliente);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    res.json(await require('../../services/perfilClientaService').guardarPaleta(id, String((req.body || {}).paleta || '')));
  }),
  subirFotoPerfil: manejar(async (req, res) => {
    const id = permitida(req, req.query.cliente);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    res.json(await require('../../services/perfilClientaService').guardarFoto(id, req.body));
  }),
  verFotoPerfil: manejar(async (req, res) => {
    const id = permitida(req, req.query.cliente);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    const foto = await require('../../services/perfilClientaService').foto(id);
    if (!foto) return res.status(404).json({ error: 'No tienes foto de perfil.' });
    res.set({ 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' }).type('image/jpeg').send(foto);
  }),
  quitarFotoPerfil: manejar(async (req, res) => {
    const id = permitida(req, req.query.cliente);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    res.json(await require('../../services/perfilClientaService').quitarFoto(id));
  }),
  // Pedir la eliminación de la cuenta de quien ingresó (no la de una hija a cargo): queda desactivada 30 días
  eliminarCuenta: manejar(async (req, res) => {
    if (!(req.session.cuentas || []).length) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    const r = await require('../../services/perfilClientaService').pedirEliminacion(req.session.documentoMiCuenta, req.body || {});
    delete req.session.cuentas;
    delete req.session.cuentasDesde;
    delete req.session.documentoMiCuenta;
    await dispositivo.olvidar(req, res);
    res.json(r);
  }),
  subirFotoProgreso: manejar(async (req, res) => {
    const id = permitida(req, req.query.cliente);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    res.json(await require('../../services/fotosProgresoService').subir(id, req.body));
  }),
  verFotoProgreso: manejar(async (req, res) => {
    const id = permitida(req, req.query.cliente);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    const ruta = await require('../../services/fotosProgresoService').archivo(id, req.params.id);
    if (!ruta) return res.status(404).json({ error: 'No encontramos esa foto.' });
    res.set({ 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
    res.type('image/jpeg').sendFile(ruta);
  }),
  eliminarFotoProgreso: manejar(async (req, res) => {
    const id = permitida(req, (req.body || {}).cliente_id);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    res.json(await require('../../services/fotosProgresoService').eliminar(id, req.params.id));
  }),
  // Comprobante de Yape de un pago pendiente: la captura llega como imagen sin envolver y el número de operación en la URL
  subirComprobanteYape: manejar(async (req, res) => {
    const id = permitida(req, req.query.cliente);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    res.json(await require('../../services/comprobantesYapeService').subir(id, req.params.id, req.body, req.query.operacion));
  }),
  // Tienda dentro de la app: la socia compra con su sesión (sin volver a escribir su DNI ni el código del correo)
  tiendaCotizar: manejar(async (req, res) => {
    const b = req.body || {};
    const id = permitida(req, b.cliente_id);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    res.json(await require('../../services/webService').cotizarEnApp(id, b));
  }),
  tiendaPedido: manejar(async (req, res) => {
    const b = req.body || {};
    const id = permitida(req, b.cliente_id);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    res.json(await require('../../services/webService').comprarEnApp(id, b));
  }),
  // Cancelar un pedido por pagar al recibir mientras se prepara
  cancelarPedido: manejar(async (req, res) => {
    res.json(await require('../../services/deliveryService').cancelarPorClienta(req.params.id, req.session.cuentas || []));
  }),
  seguimiento: manejar(async (req, res) => {
    const s = await require('../../services/repartidorService').seguimiento(req.params.id, req.session.cuentas || []);
    if (!s) return res.status(404).json({ error: 'No encontramos ese pedido en tu cuenta.' });
    res.json(s);
  }),
  // Cambiar su correo y su celular (el correo nuevo, confirmado con el código que le llegó)
  actualizarDatos: manejar(async (req, res) => {
    const b = req.body || {};
    const id = permitida(req, b.cliente_id);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    const r = await miCuenta.actualizarContacto(id, { correo: b.correo, telefono: b.telefono, verificacion: b.verificacion });
    res.json({ correo: r.correo, celular: r.celular, cambios: r.cambios });
  }),
  // Renovar su membresía en línea (o la de una menor a su cargo): el cobro y el registro son los de la página Membresías
  renovar: manejar(async (req, res) => {
    const b = req.body || {};
    const id = permitida(req, b.cliente_id);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    res.json(await require('../../services/webService').renovarCuenta(id, b));
  }),
  // Foto que tomó el repartidor al entregar (solo de los pedidos de sus cuentas)
  fotoEntrega: manejar(async (req, res) => {
    const foto = await require('../../services/deliveryService').fotoEntrega(req.params.id, req.session.cuentas || []);
    if (!foto) return res.status(404).end();
    res.set('Cache-Control', 'private, max-age=86400').type('jpeg').send(foto);
  }),
  fotoRepartidor: manejar(async (req, res) => {
    const foto = await require('../../services/repartidorService').fotoParaClienta(req.params.id, req.session.cuentas || []);
    if (!foto) return res.status(404).end();
    res.set('Cache-Control', 'private, max-age=3600').type('jpeg').send(foto);
  }),
  pagos: manejar(async (req, res) => {
    const id = permitida(req, req.query.cliente);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    const { pagina, periodo, desde, cantidad } = req.query;
    res.json(await miCuenta.historialPagos(id, periodo !== undefined ? { periodo: String(periodo), desde, cantidad } : { pagina }));
  }),
  // La app no puede mandar su token al abrir el navegador: pide un enlace firmado de 10 minutos
  enlaceVoucher: manejar(async (req, res) => {
    const id = permitida(req, req.body && req.body.cliente_id);
    if (!id) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    await miCuenta.datosVoucher(id, req.params.id); // ese pago es de esa cuenta y ya tiene váucher
    res.json({ url: miCuenta.enlaceVoucher(id, req.params.id) });
  }),
  // PDF del váucher: con la sesión de Mi cuenta o con el enlace firmado
  voucher: manejar(async (req, res) => {
    const id = req.query.t ? miCuenta.leerEnlaceVoucher(req.query.t, req.params.id) : permitida(req, req.query.cliente);
    if (!id) return res.status(req.query.t ? 410 : 401).json({ error: req.query.t ? 'El enlace venció. Vuelve a tocar "Váucher" en la app.' : 'Ingresa con tu documento.' });
    const datos = await miCuenta.datosVoucher(id, req.params.id);
    const pdf = await require('../../services/pdfService').generarVoucher(datos);
    const nombre = `voucher-${String(datos.comprobante).replace(/[^\w-]/g, '')}.pdf`;
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${req.query.descargar === '0' ? 'inline' : 'attachment'}; filename="${nombre}"`,
      'Cache-Control': 'private, no-store'
    });
    res.send(pdf);
  }),

  // Notificaciones push: el celular avisa su token de Expo; recibe los avisos de todas las cuentas de la sesión
  registrarPush: manejar(async (req, res) => {
    const ids = req.session.cuentas || [];
    if (!ids.length) return res.status(401).json({ error: 'Ingresa con tu documento.' });
    const b = req.body || {};
    res.json(await require('../../services/pushService').registrar(ids, b.token, b.plataforma));
  }),
  quitarPush: manejar(async (req, res) => res.json(await require('../../services/pushService').quitar((req.body || {}).token))),
  salir: manejarBase(async (req, res) => {
    delete req.session.cuentas;
    await dispositivo.olvidar(req, res); // este celular ya no entra solo
    res.json({ success: true });
  })
};
