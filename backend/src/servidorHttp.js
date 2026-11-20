// Servidor HTTP + WebSocket (socket.io) compartiendo la sesión de Express
const http = require('http');
const { Server } = require('socket.io');
const { iniciarSocketAsistencia } = require('./sockets/asistenciaFacial');
const { iniciarSocketWeb } = require('./sockets/web');
const { iniciarSocketDelivery } = require('./sockets/delivery');

// tareas = false en las pruebas automáticas (no corren las tareas programadas)
function iniciarServidorHttp(app, puerto, alIniciar, { tareas = true } = {}) {
  const servidor = http.createServer(app);
  const io = new Server(servidor, {
    maxHttpBufferSize: 2 * 1024 * 1024 // cuadros JPEG de la cámara (~50-150 KB)
  });
  iniciarSocketAsistencia(io, app.get('sessionMiddleware'));
  iniciarSocketWeb(io); // avisos en tiempo real a la página web pública
  iniciarSocketDelivery(io, app.get('sessionMiddleware')); // ubicación en vivo del repartidor
  servidor.listen(puerto, () => {
    if (tareas) require('./services/tareasProgramadas').iniciarTareas();
    if (tareas) require('./services/finOfertasService').iniciar(); // pantallas al día cuando termina una oferta
    if (alIniciar) alIniciar();
  });
  return { servidor, io };
}

module.exports = { iniciarServidorHttp };
