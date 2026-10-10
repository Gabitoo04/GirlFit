// Servidor HTTP + WebSocket (socket.io) compartiendo la sesión de Express
const http = require('http');
const { Server } = require('socket.io');
const { iniciarSocketAsistencia } = require('./sockets/asistenciaFacial');

// tareas = false en las pruebas automáticas (no corren las tareas programadas)
function iniciarServidorHttp(app, puerto, alIniciar, { tareas = true } = {}) {
  const servidor = http.createServer(app);
  const io = new Server(servidor, {
    maxHttpBufferSize: 2 * 1024 * 1024 // cuadros JPEG de la cámara (~50-150 KB)
  });
  iniciarSocketAsistencia(io, app.get('sessionMiddleware'));
  servidor.listen(puerto, () => {
    if (tareas) require('./services/tareasProgramadas').iniciarTareas();
    if (alIniciar) alIniciar();
  });
  return { servidor, io };
}

module.exports = { iniciarServidorHttp };
