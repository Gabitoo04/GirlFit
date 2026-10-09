// Servidor HTTP + WebSocket (socket.io) compartiendo la sesión de Express
const http = require('http');
const { Server } = require('socket.io');
const { iniciarSocketAsistencia } = require('./sockets/asistenciaFacial');

function iniciarServidorHttp(app, puerto, alIniciar) {
  const servidor = http.createServer(app);
  const io = new Server(servidor, {
    maxHttpBufferSize: 2 * 1024 * 1024 // cuadros JPEG de la cámara (~50-150 KB)
  });
  iniciarSocketAsistencia(io, app.get('sessionMiddleware'));
  servidor.listen(puerto, () => {
    require('./services/tareasProgramadas').iniciarTareas();
    if (alIniciar) alIniciar();
  });
  return { servidor, io };
}

module.exports = { iniciarServidorHttp };
