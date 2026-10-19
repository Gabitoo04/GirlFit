// =============================================
// GIRL FIT - Asistencia facial en vivo (WebSocket)
// =============================================
// Flujo por cámara conectada:
//   navegador --(cuadro JPEG)--> servidor: detectar -> seguir -> identificar -> registrar asistencia
//   navegador <--(recuadros + eventos de asistencia)-- servidor
// Control de flujo: el navegador envía el siguiente cuadro solo cuando recibe la respuesta
// del anterior, así nunca se acumula retraso aunque lleguen 5-6 personas a la vez.
const { CONFIG, obtenerMotor, decodificarJPEG } = require('../services/facial');
const galeria = require('../services/facial/galeria');
const asistenciaService = require('../services/asistenciaService');
const asistenciaPersonal = require('../services/asistenciaPersonalService');
const { obtenerRutasPerfil } = require('../middlewares/authMiddleware');

const VOTOS_PARA_CONFIRMAR = 2;      // de los últimos 3 intentos
const INTENTOS_DESCONOCIDO = 5;      // sin coincidencia -> "Desconocido"
const REVERIFICAR_CADA = 20;         // cuadros; por si dos personas se cruzan
const TRACK_EXPIRA_MS = 1500;        // un rostro que no aparece en 1.5 s se olvida
const COOLDOWN_REGISTRO_MS = 5 * 60 * 1000;

// Compartido entre todas las cámaras: evita registrar dos veces a la misma clienta
const ultimoRegistro = new Map(); // cliente_id (o "u<id>" del personal) -> timestamp

// El personal se distingue de las clientas con la clave "u<id>" (reconocido por su foto de perfil)
const esPersonal = (clave) => typeof clave === 'string' && clave.startsWith('u');

// Clienta o trabajador: el que más se parezca. Si la clienta reconocida es también del personal (mismo DNI),
// cuenta como personal: se registra su entrada o salida de trabajo (su ingreso como clienta lo marca recepción)
async function identificarRostro(descriptor) {
  const clienta = await galeria.identificar(descriptor);
  const personal = await galeria.identificarPersonal(descriptor);
  if (personal && (!clienta || personal.similitud > clienta.similitud)) {
    return { cliente_id: 'u' + personal.usuario_id, nombre: personal.nombre, similitud: personal.similitud };
  }
  if (clienta && clienta.similitud >= CONFIG.umbral) {
    const trabajador = await galeria.personalDeClienta(clienta.cliente_id);
    if (trabajador) return { cliente_id: 'u' + trabajador.usuario_id, nombre: trabajador.nombre, similitud: clienta.similitud };
  }
  return clienta;
}

function iou(a, b) {
  const x1 = Math.max(a[0], b[0]), y1 = Math.max(a[1], b[1]);
  const x2 = Math.min(a[2], b[2]), y2 = Math.min(a[3], b[3]);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  return inter / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter || 1);
}

class Seguidor {
  constructor() { this.tracks = []; this.siguienteId = 1; }

  // Asocia detecciones del cuadro con rostros ya seguidos (por solapamiento de recuadros)
  actualizar(detecciones, ahora) {
    const libres = new Set(this.tracks.map((_, i) => i));
    const asignados = [];
    for (const d of detecciones) {
      let mejor = -1, mejorIou = 0.3;
      for (const i of libres) {
        const v = iou(this.tracks[i].box, d.box);
        if (v > mejorIou) { mejorIou = v; mejor = i; }
      }
      let t;
      if (mejor >= 0) { t = this.tracks[mejor]; libres.delete(mejor); }
      else {
        t = { id: this.siguienteId++, historial: [], estado: 'analizando', cliente: null, intentos: 0, cuadros: 0 };
        this.tracks.push(t);
      }
      t.box = d.box; t.deteccion = d; t.vistoEn = ahora; t.cuadros++;
      asignados.push(t);
    }
    this.tracks = this.tracks.filter(t => ahora - t.vistoEn < TRACK_EXPIRA_MS);
    return asignados;
  }
}

function necesitaIdentificar(t) {
  if (t.estado === 'analizando') return true;
  if (t.estado === 'desconocido') return t.cuadros % 5 === 0;       // sigue intentando, más lento
  return t.cuadros % REVERIFICAR_CADA === 0;                        // reconocido: re-verificar
}

function registrarVoto(t, resultado) {
  const ok = resultado && resultado.similitud >= CONFIG.umbral;
  t.historial.push(ok ? { cliente_id: resultado.cliente_id, nombre: resultado.nombre, similitud: resultado.similitud } : null);
  if (t.historial.length > 3) t.historial.shift();
  t.intentos++;

  // ¿Al menos 2 de los últimos 3 apuntan a la misma clienta?
  const conteo = new Map();
  for (const h of t.historial) if (h) conteo.set(h.cliente_id, (conteo.get(h.cliente_id) || 0) + 1);
  const [ganador, votos] = [...conteo.entries()].sort((a, b) => b[1] - a[1])[0] || [];

  if (votos >= VOTOS_PARA_CONFIRMAR) {
    const ultimos = t.historial.filter(h => h && h.cliente_id === ganador);
    const cambio = t.cliente && t.cliente.cliente_id !== ganador;
    t.cliente = { cliente_id: ganador, nombre: ultimos[ultimos.length - 1].nombre, similitud: Math.max(...ultimos.map(h => h.similitud)) };
    t.estado = 'reconocido';
    return { confirmado: true, cambio };
  }
  if (t.estado === 'reconocido' && t.historial.every(h => !h)) { t.estado = 'analizando'; t.cliente = null; t.historial = []; }
  if (t.estado === 'analizando' && t.intentos >= INTENTOS_DESCONOCIDO) t.estado = 'desconocido';
  return { confirmado: false };
}

async function registrarAsistencia(socket, cliente, foto) {
  const ahora = Date.now();
  const previo = ultimoRegistro.get(cliente.cliente_id);
  if (previo && ahora - previo < COOLDOWN_REGISTRO_MS) {
    // Ya se registró hace poco (quizá en otra pantalla o antes de recargar): no se guarda de nuevo, pero esta
    // pantalla igual lo muestra, una vez por persona
    const avisados = socket.data.avisados || (socket.data.avisados = new Map());
    const aviso = avisados.get(cliente.cliente_id);
    if (aviso && ahora - aviso < COOLDOWN_REGISTRO_MS) return;
    avisados.set(cliente.cliente_id, ahora);
    const hace = Math.max(1, Math.round((ahora - previo) / 60000));
    socket.emit('asistencia', { personal: esPersonal(cliente.cliente_id), nombre: cliente.nombre, similitud: +cliente.similitud.toFixed(3), hora: new Date().toISOString(), resultado: 'ya_registrada', mensaje: `Ya se registró hace ${hace} min` });
    return;
  }
  ultimoRegistro.set(cliente.cliente_id, ahora);
  (socket.data.avisados || (socket.data.avisados = new Map())).set(cliente.cliente_id, ahora);
  if (esPersonal(cliente.cliente_id)) return registrarPersonal(socket, cliente);

  const evento = { cliente_id: cliente.cliente_id, nombre: cliente.nombre, similitud: +cliente.similitud.toFixed(3), hora: new Date().toISOString() };
  try {
    const r = await asistenciaService.registrarIngreso(cliente.cliente_id, 'Facial', { foto });
    if (r.estado === 'Aprobado') socket.emit('asistencia', { ...evento, resultado: 'exito', mensaje: r.notas });
    else if (r.estado === 'Duplicado') socket.emit('asistencia', { ...evento, resultado: 'ya_registrada', mensaje: r.notas });
    else socket.emit('asistencia', { ...evento, resultado: 'denegado', mensaje: r.notas });
  } catch (e) {
    console.error('[asistenciaFacial] Error registrando asistencia:', e);
    ultimoRegistro.delete(cliente.cliente_id); // permitir reintento
    socket.emit('asistencia', { ...evento, resultado: 'error', mensaje: 'No se pudo registrar la asistencia' });
  }
}

// Trabajador: entrada o salida (asistencia del personal)
async function registrarPersonal(socket, cliente) {
  const evento = { personal: true, nombre: cliente.nombre, similitud: +cliente.similitud.toFixed(3), hora: new Date().toISOString() };
  try {
    const r = await asistenciaPersonal.marcar(Number(cliente.cliente_id.slice(1)));
    socket.emit('asistencia', { ...evento, resultado: r.tipo === 'entrada' ? 'personal' : 'ya_registrada', tipo: r.tipo, mensaje: r.mensaje });
  } catch (e) {
    console.error('[asistenciaFacial] Error registrando al personal:', e);
    ultimoRegistro.delete(cliente.cliente_id);
    socket.emit('asistencia', { ...evento, resultado: 'error', mensaje: 'No se pudo registrar la asistencia del personal' });
  }
}

async function procesarCuadro(socket, seguidor, jpeg) {
  const t0 = performance.now();
  const motor = await obtenerMotor();
  const imagen = await decodificarJPEG(Buffer.from(jpeg));
  const detecciones = await motor.detectar(imagen);
  const tracks = seguidor.actualizar(detecciones, Date.now());

  // Descriptores solo para los rostros que lo necesitan, todos en un lote
  const pendientes = tracks.filter(necesitaIdentificar);
  if (pendientes.length > 0) {
    const descriptores = await motor.extraerDescriptores(imagen, pendientes.map(t => t.deteccion));
    for (let i = 0; i < pendientes.length; i++) {
      const t = pendientes[i];
      const resultado = await identificarRostro(descriptores[i]);
      const { confirmado } = registrarVoto(t, resultado);
      if (confirmado) registrarAsistencia(socket, t.cliente, { jpeg, caja: t.box }); // no se espera: no frena el video
    }
  }

  return {
    ancho: imagen.width,
    alto: imagen.height,
    ms: Math.round(performance.now() - t0),
    rostros: tracks.map(t => ({
      id: t.id,
      box: t.box.map(Math.round),
      estado: t.estado,
      nombre: t.cliente ? t.cliente.nombre : null,
      personal: !!(t.cliente && esPersonal(t.cliente.cliente_id)),
      similitud: t.cliente ? +t.cliente.similitud.toFixed(3) : null
    }))
  };
}

function iniciarSocketAsistencia(io, sessionMiddleware) {
  const ns = io.of('/asistencia-facial');
  ns.use((socket, next) => sessionMiddleware(socket.request, {}, next));

  // Solo staff con sesión y con el módulo "Asistencia Facial LIVE"
  ns.use(async (socket, next) => {
    // Solo en la laptop del gimnasio o en un equipo autorizado (como el resto del panel)
    try { if (!(await require('../services/equiposService').permitido(socket.request))) return next(new Error('Este equipo no está autorizado para el panel.')); }
    catch (e) { return next(new Error('Error verificando el equipo')); }
    const s = socket.request.session;
    if (!s || !s.userId) return next(new Error('No autorizado. Inicia sesión.'));
    if (s.userPerfil === 'Admin') return next();
    try {
      const rutas = await obtenerRutasPerfil(s.userPerfil);
      return rutas.has('asistencia_live') ? next() : next(new Error('Tu perfil no tiene acceso a la asistencia facial.'));
    } catch (e) { return next(new Error('Error verificando permisos')); }
  });

  ns.on('connection', async (socket) => {
    const seguidor = new Seguidor();
    let procesando = false;

    try {
      await obtenerMotor();
      const g = await galeria.obtener();
      socket.emit('listo', { registradas: new Set(g.filas).size });
    } catch (e) {
      console.error('[asistenciaFacial] Motor no disponible:', e.message);
      socket.emit('error-motor', { mensaje: 'El motor facial no está disponible: en el servidor ejecuta npm run descargar-modelos' });
    }

    socket.on('cuadro', async (jpeg, ack) => {
      if (typeof ack !== 'function') return;
      if (procesando) return ack({ ocupado: true });
      procesando = true;
      try {
        ack(await procesarCuadro(socket, seguidor, jpeg));
      } catch (e) {
        console.error('[asistenciaFacial] Error procesando cuadro:', e);
        ack({ error: 'Error procesando el cuadro' });
      } finally {
        procesando = false;
      }
    });
  });
}

module.exports = { iniciarSocketAsistencia, identificarRostro };
