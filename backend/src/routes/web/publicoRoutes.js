// =============================================
// GIRL FIT - API pública de la página web (sin login)
// =============================================
// Solo expone lo necesario: planes, productos, sedes y entrenadoras activos, y los cobros en línea.
// Límites por IP: pocas identificaciones fallidas (evita adivinar DNIs) y pocos pagos seguidos.
const express = require('express');
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const web = require('../../controllers/web/webController');
const { limitarIntentos, limitarSolicitudes } = require('../../middlewares/limitarIntentos');

// Ajustables en el .env (las pruebas automáticas los suben)
const limiteFallos = limitarIntentos({ nombre: 'web-publica', maxFallos: Number(process.env.WEB_LIMITE_FALLOS) || 15, ventanaMs: 15 * 60 * 1000, mensaje: 'Demasiados intentos desde tu conexión.' });
const limitePagos = limitarSolicitudes({ max: Number(process.env.WEB_LIMITE_PAGOS) || 10, ventanaMs: 10 * 60 * 1000, mensaje: 'Demasiados pagos seguidos desde tu conexión. Espera unos minutos.' });

// Catálogo
router.get('/planes', web.planes);
router.get('/productos', web.productos);
// Pase de invitada: si está activo, cuántos días de anticipación y el descuento; y pedirlo (con correo verificado)
router.get('/pase', (req, res) => { const c = require('../../services/pasesService').config(); res.json({ activo: c.activo, dias: c.dias, descuento: c.descuento }); });
router.post('/pase', limiteFallos, async (req, res, next) => { try { res.json(await require('../../services/pasesService').pedir(req.body || {})); } catch (e) { next(e); } });
// "Trae a tu amiga": de quién es un código (solo su primer nombre) y cuántos días gana la amiga. Con límite de fallos.
router.get('/amiga/:codigo', limiteFallos, async (req, res, next) => {
  try {
    const referidos = require('../../services/referidosService');
    const c = referidos.config();
    const d = c.activo ? await referidos.duenaDe(req.params.codigo) : null;
    if (!d) return res.status(404).json({ error: 'Ese código de amiga no existe.' });
    res.json({ codigo: d.codigo, nombre: d.nombre, dias_amiga: c.dias_amiga });
  } catch (e) { next(e); }
});
// Combos con descuento vigentes (la tienda los muestra y el carrito los aplica solo)
router.get('/combos', async (req, res, next) => { try { res.json(await require('../../services/combosService').publicos()); } catch (e) { next(e); } });
router.get('/productos/:id/foto/:n', web.fotoProducto); // con caché de un año (la versión va en ?v=)
router.get('/sedes', web.sedes);
router.get('/entrenadoras', web.entrenadoras);
router.get('/entrenadoras/:id/foto', web.fotoEntrenadora); // fotos con caché de un año (versión en ?v=)
router.get('/espacios', web.espacios);
router.get('/espacios/:id/foto/:n', web.fotoEspacio);
// Aforo en vivo: cuántas personas hay ahora (solo el número)
router.get('/aforo', require('../../utils/controlador').manejar(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await require('../../services/aforoService').estado());
}));
// Foto de portada de cada ejercicio que tiene guía (para mostrar miniaturas en listas)
router.get('/ejercicios/fotos', (req, res) => {
  res.set('Cache-Control', 'public, max-age=3600');
  res.json(require('../../services/guiaEjerciciosService').fotos());
});
// Guía de un ejercicio (fotos, pasos y músculos): ?nombre=Sentadilla con barra
router.get('/ejercicios/guia', require('../../utils/controlador').manejar(async (req, res) => {
  res.set('Cache-Control', 'public, max-age=3600');
  res.json(require('../../services/guiaEjerciciosService').guia(req.query.nombre));
}));
// Catálogo de ejercicios (nombre, músculo, equipo y foto si tiene guía) para armar rutinas propias en la app
router.get('/ejercicios/catalogo', (req, res) => {
  res.set('Cache-Control', 'public, max-age=3600');
  res.json(require('../../services/rutinasPropiasService').catalogoEjercicios());
});
router.get('/carrusel', web.carrusel);
router.get('/carrusel/:id/foto', web.fotoCarrusel);

// Términos, privacidad y Libro de Reclamaciones virtual (pocas hojas por IP: evita llenar el libro con spam)
const limiteReclamos = limitarSolicitudes({ max: Number(process.env.WEB_LIMITE_RECLAMOS) || 5, ventanaMs: 60 * 60 * 1000, mensaje: 'Ya registraste varias hojas desde tu conexión. Si necesitas otra, escríbenos o acércate a la sede.' });
router.get('/legal', web.legal);
router.post('/reclamaciones', limiteReclamos, require('../../controllers/panel/reclamacionController').registrar);

// Pasarela
router.get('/pasarela/config', web.configPasarela);
router.post('/pasarela/tokenizar', limiteFallos, web.tokenizar);

// Identificación de socias y verificación de correo
router.post('/socia', limiteFallos, web.consultarSocia);
router.post('/correo/codigo', limiteFallos, web.solicitarCodigo);
router.post('/correo/verificar', limiteFallos, web.verificarCodigo);

// Mi cuenta (clientas): DNI o correo + contraseña (la primera vez se crea con un código al correo) -> ver su
// membresía, rutina, asistencias y pagos
const miCuenta = require('../../controllers/web/miCuentaController');
router.post('/mi-cuenta/codigo', limiteFallos, miCuenta.codigo);
router.post('/mi-cuenta/ingresar', limiteFallos, miCuenta.ingresar);
router.post('/mi-cuenta/clave', limiteFallos, miCuenta.clave);
router.get('/mi-cuenta', miCuenta.resumen);
router.get('/mi-cuenta/sesion', miCuenta.sesion);
router.post('/mi-cuenta/salir', miCuenta.salir);
// Notificaciones push de la app: registrar este celular (sus cuentas) o dejar de recibir
router.post('/mi-cuenta/push', limiteFallos, miCuenta.registrarPush);
router.post('/mi-cuenta/push/quitar', miCuenta.quitarPush);
// Reservas de clases grupales (con la sesión de Mi cuenta)
router.get('/mi-cuenta/clases', miCuenta.clases);
router.post('/mi-cuenta/reservas', limiteFallos, miCuenta.reservar);
router.post('/mi-cuenta/reservas/:id/cancelar', miCuenta.cancelarReserva);
// Progreso: "Hice mi entrenamiento de hoy"
router.get('/mi-cuenta/progreso', miCuenta.progreso);
router.post('/mi-cuenta/entrenamientos', miCuenta.marcarEntrenamiento);
router.post('/mi-cuenta/entrenamientos/deshacer', miCuenta.deshacerEntrenamiento);
// Historial de pagos y váucher en PDF (con la sesión, o con un enlace firmado de 10 min que pide la app)
router.get('/mi-cuenta/pagos', miCuenta.pagos);
router.get('/mi-cuenta/asistencias', miCuenta.asistencias);
router.get('/mi-cuenta/pedidos', miCuenta.pedidos);
router.get('/mi-cuenta/comunidad', miCuenta.comunidad);
// Rutina según su ciclo (datos de salud, solo de ella): ver la fase, activarlo, "me llegó el periodo", corregir y borrar todo
router.get('/mi-cuenta/ciclo', miCuenta.ciclo);
router.post('/mi-cuenta/ciclo', miCuenta.guardarCiclo);
router.post('/mi-cuenta/ciclo/periodo', miCuenta.registrarPeriodo);
router.post('/mi-cuenta/ciclo/periodo/quitar', miCuenta.quitarPeriodo);
router.post('/mi-cuenta/ciclo/borrar', miCuenta.borrarCiclo);
// Seguimiento del delivery en el mapa (la ubicación en vivo llega por WebSocket) y la foto de quien lo lleva
router.get('/mi-cuenta/pedidos/:id/seguimiento', miCuenta.seguimiento);
router.get('/mi-cuenta/pedidos/:id/foto-entrega', miCuenta.fotoEntrega);
router.post('/mi-cuenta/pedidos/:id/cancelar', miCuenta.cancelarPedido); // solo por pagar al recibir y antes de que esté listo
router.get('/mi-cuenta/repartidor/:id/foto', miCuenta.fotoRepartidor);
router.post('/mi-cuenta/pagos/:id/enlace', miCuenta.enlaceVoucher);
router.get('/mi-cuenta/pagos/:id/voucher', miCuenta.voucher);

// Rutinas propias de la socia (aparte de la de su entrenadora): listar, plantillas del gimnasio, crear, guardar y eliminar
router.get('/mi-cuenta/rutinas-propias', miCuenta.rutinasPropias);
router.get('/mi-cuenta/rutinas-propias/plantillas', miCuenta.plantillasRutina);
router.post('/mi-cuenta/rutinas-propias', miCuenta.crearRutinaPropia);
router.post('/mi-cuenta/rutinas-propias/:id', miCuenta.guardarRutinaPropia);
router.post('/mi-cuenta/rutinas-propias/:id/eliminar', miCuenta.eliminarRutinaPropia);

// Fotos de progreso (privadas, solo de la socia): listar, subir (imagen sin envolver, hasta 12 MB), ver y eliminar
const limiteFotos = limitarSolicitudes({ max: Number(process.env.WEB_LIMITE_FOTOS) || 120, ventanaMs: 10 * 60 * 1000, mensaje: 'Subiste muchas fotos seguidas. Espera unos minutos.' });
const imagenCruda = express.raw({ type: ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/octet-stream'], limit: '12mb' });
router.get('/mi-cuenta/fotos-progreso', miCuenta.fotosProgreso);
router.post('/mi-cuenta/fotos-progreso', limiteFotos, imagenCruda, miCuenta.subirFotoProgreso);
// Mi perfil: paleta de la app, foto de perfil (la ve ella y recepción) y eliminar la cuenta (30 días para arrepentirse)
router.post('/mi-cuenta/perfil/paleta', miCuenta.guardarPaleta);
router.post('/mi-cuenta/perfil/foto', limiteFotos, imagenCruda, miCuenta.subirFotoPerfil);
router.get('/mi-cuenta/perfil/foto', miCuenta.verFotoPerfil);
router.post('/mi-cuenta/perfil/foto/quitar', miCuenta.quitarFotoPerfil);
router.post('/mi-cuenta/eliminar', limiteFallos, miCuenta.eliminarCuenta);
router.get('/mi-cuenta/fotos-progreso/:id/archivo', miCuenta.verFotoProgreso);
router.post('/mi-cuenta/fotos-progreso/:id/eliminar', miCuenta.eliminarFotoProgreso);
// Comprobante de Yape de un pago pendiente (la captura, hasta 12 MB; ?operacion=...)
router.post('/mi-cuenta/pagos/:id/comprobante-yape', limiteFotos, imagenCruda, miCuenta.subirComprobanteYape);

// Tienda de la app (con la sesión de Mi cuenta): precio con su descuento de socia y el pedido (tarjeta, Yape o al recibir)
router.post('/mi-cuenta/tienda/cotizar', miCuenta.tiendaCotizar);
router.post('/mi-cuenta/tienda/pedido', limitePagos, miCuenta.tiendaPedido);

// Cobros
router.post('/inscripcion/revisar', limiteFallos, web.revisarInscripcion);
router.post('/inscripcion', limiteFallos, limitePagos, web.inscribir);
router.post('/renovacion', limiteFallos, limitePagos, web.renovar);
// Renovar desde Mi cuenta (web o app) con la sesión abierta: paga en línea sin volver a escribir su DNI
router.post('/mi-cuenta/renovar', limitePagos, miCuenta.renovar);
// Cambiar su correo y su celular (el nombre y el DNI solo en recepción)
router.post('/mi-cuenta/datos', limiteFallos, miCuenta.actualizarDatos);
router.post('/pedido', limiteFallos, limitePagos, web.comprar);
// Precio del carrito para quien compra (con el descuento de socia si le toca), antes de pagar
router.post('/pedido/cotizar', limiteFallos, web.cotizarPedido);
router.get('/delivery', web.delivery); // costo del envío y desde cuánto es gratis
const limiteDirecciones = limitarSolicitudes({ max: Number(process.env.WEB_LIMITE_DIRECCIONES) || 60, ventanaMs: 10 * 60 * 1000, mensaje: 'Demasiadas búsquedas de dirección. Escríbela a mano o espera unos minutos.' });
router.get('/direccion', limiteDirecciones, web.direccion); // calle y distrito de un punto del mapa
router.get('/direccion/buscar', limiteDirecciones, web.buscarDireccion); // punto del mapa de una dirección escrita
// Sugerencias mientras escribe la dirección (cada letra pide, por eso su límite es más alto)
const limiteSugerencias = limitarSolicitudes({ max: Number(process.env.WEB_LIMITE_SUGERENCIAS) || 300, ventanaMs: 10 * 60 * 1000, mensaje: 'Demasiadas búsquedas de dirección. Escríbela a mano o espera unos minutos.' });
router.get('/direccion/sugerir', limiteSugerencias, web.sugerirDireccion);
router.get('/direccion/centro', web.centroMapa); // dónde abre el mapa del delivery (la sede del gimnasio)
// "Trabaja con nosotros": postular como repartidor (con foto)
const limitePostulaciones = limitarSolicitudes({ max: Number(process.env.WEB_LIMITE_POSTULACIONES) || 5, ventanaMs: 60 * 60 * 1000, mensaje: 'Ya enviaste varias postulaciones desde tu conexión. Intenta más tarde.' });
router.post('/repartidores/postular', limiteFallos, limitePostulaciones, (req, res, next) => require('../../services/repartidorService').postular(req.body || {}).then(r => res.json(r)).catch(next));

// Avisos de Mercado Pago (pagos que estaban en revisión). Solo dispara una consulta a Mercado Pago.
const limiteAvisos = limitarSolicitudes({ max: 300, ventanaMs: 10 * 60 * 1000, mensaje: 'Demasiadas notificaciones.' });
router.post('/webhooks/mercadopago', limiteAvisos, web.webhookMercadoPago);

module.exports = router;
