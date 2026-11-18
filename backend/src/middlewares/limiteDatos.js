// =============================================
// GIRL FIT - Tamaño máximo de los datos que llegan (JSON y formularios)
// =============================================
// Leer un JSON enorme ocupa al servidor y su memoria: si cualquiera pudiera mandar 10 MB a una ruta pública, unas
// cuantas peticiones seguidas lo frenarían para todos. Por eso:
//   - Web, app de las clientas y portal del repartidor (sin sesión del personal): 100 KB. Un pedido, una inscripción o
//     un reclamo pesan pocos KB; sus fotos (progreso, comprobante de Yape) llegan aparte, como imagen cruda
//     (routes/web/publicoRoutes.js, con su propio límite).
//   - Personal con sesión (ya pasó por el equipo autorizado y el login): 10 MB, por las fotos de productos, carrusel,
//     logos, entrenadoras y Mi perfil, que viajan dentro del JSON.
//   - Postular como repartidor (pública, con foto en el JSON): 9 MB. El servicio acepta hasta 6 MB de imagen, que en
//     base64 ocupan unos 8 MB; la ruta permite pocas postulaciones por hora.
// Lo que pasa del límite recibe 413 "demasiado grandes" (utils/errores.js).
const express = require('express');

const PUBLICO = '100kb';
const PERSONAL = '10mb';
const RUTAS_CON_FOTO = { '/api/publico/repartidores/postular': '9mb' };

const lectores = new Map(); // límite -> [json, formulario]
function lectoresDe(limite) {
  if (!lectores.has(limite)) lectores.set(limite, [express.json({ limit: limite }), express.urlencoded({ limit: limite, extended: true })]);
  return lectores.get(limite);
}

function limiteDe(req) {
  const ruta = req.path.replace(/\/+$/, '');
  if (RUTAS_CON_FOTO[ruta]) return RUTAS_CON_FOTO[ruta];
  return req.session && req.session.userId ? PERSONAL : PUBLICO;
}

function limiteDatos(req, res, next) {
  const [json, formulario] = lectoresDe(limiteDe(req));
  json(req, res, (err) => (err ? next(err) : formulario(req, res, next)));
}

module.exports = limiteDatos;
module.exports.limiteDe = limiteDe;
