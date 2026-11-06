// =============================================
// GIRL FIT - Asistencia facial en vivo (WebSocket)
// =============================================
// El navegador solo captura cuadros y dibuja. El servidor detecta, sigue y reconoce los rostros y registra la
// asistencia (backend/src/sockets/asistenciaFacial.js). El siguiente cuadro se envía cuando llega la respuesta
// del anterior (nunca hay cuadros en cola). Al salir del módulo se apagan la cámara y la conexión.
import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import Modal from 'react-bootstrap/Modal';
import Pagina from '../componentes/Pagina.jsx';
import { cargarEscaneo } from '../nucleo/escaneoFacial';
import './AsistenciaFacial.css';

const COLORES = { reconocido: 'rgba(40, 167, 69, 0.95)', analizando: 'rgba(255, 193, 7, 0.95)', desconocido: 'rgba(220, 53, 69, 0.95)' };
const ESTILOS = {
  exito: { clase: 'text-success', icono: 'fa-check-circle', texto: () => 'INGRESO REGISTRADO' },
  ya_registrada: { clase: 'text-info', icono: 'fa-check-double', texto: () => 'YA SE REGISTRÓ HOY' },
  fuera_horario: { clase: 'text-warning', icono: 'fa-hourglass-end', texto: () => 'FUERA DE HORARIO' },
  personal: { clase: 'text-info', icono: 'fa-id-badge', texto: () => 'EN SU TURNO (PERSONAL)' },
  denegado: { clase: 'text-danger', icono: 'fa-times-circle', texto: () => 'DENEGADO' },
  error: { clase: 'text-danger', icono: 'fa-exclamation-triangle', texto: () => 'ERROR' }
};
const esperar = (ms) => new Promise(r => setTimeout(r, ms));
const fecha = (f) => (f ? f.split('-').reverse().join('/') : '—');
const COLOR_ESTADO = { Activa: 'success', Vencida: 'secondary', Cancelada: 'danger' };

// Una tabla de membresías del historial (con sus cambios y congelamientos)
function TablaMembresias({ titulo, lista }) {
  if (!lista.length) return null;
  return (
    <>
      <h6 className="fw-bold mb-2 mt-3">{titulo}</h6>
      <div className="table-responsive">
        <table className="table table-sm align-middle mb-0">
          <thead><tr><th>Membresía</th><th>Desde</th><th>Hasta</th><th>Estado</th><th className="text-end">Asistencias</th></tr></thead>
          <tbody>
            {lista.map((m, i) => (
              <tr key={i}>
                <td>
                  {m.tipo}
                  {(m.cambios || []).map((c, j) => (
                    <div key={`c${j}`} className="small text-primary"><i className="fas fa-right-left me-1"></i>Cambió el {fecha(c.fecha)}: {c.de} → {c.a}{c.dias_restantes ? ` (le quedaban ${c.dias_restantes} días)` : ''}</div>
                  ))}
                  {m.congelamientos.map((g, j) => (
                    <div key={j} className="small text-info"><i className="fas fa-snowflake me-1"></i>Congeló su membresía {g.dias} días ({fecha(g.desde)} al {fecha(g.hasta)}){g.estado === 'Activo' ? ' · en curso' : ''}{g.motivo ? ` · ${g.motivo}` : ''}</div>
                  ))}
                  {m.cupo_congelamiento && m.cupo_congelamiento.usados > 0 ? (
                    <div className="small text-muted">Usó {m.cupo_congelamiento.usados} de {m.cupo_congelamiento.maximo} días de congelamiento</div>
                  ) : null}
                </td>
                <td>{fecha(m.inicio)}</td>
                <td>{fecha(m.vence)}</td>
                <td><span className={`badge bg-${COLOR_ESTADO[m.estado] || 'secondary'}`}>{m.estado}</span></td>
                <td className="text-end fw-bold">{m.asistencias}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

// Ventana "Ver más": el historial de una clienta que vuelve. Arriba, cuánto fue socia antes de irse y cuánto
// tiempo estuvo sin venir; abajo, las membresías con las que vuelve y las que tuvo antes.
function VentanaHistorial({ registro, alCerrar }) {
  const h = registro?.historial;
  const ahora = h ? h.membresias.filter(m => m.periodo === 'ahora') : [];
  const antes = h ? h.membresias.filter(m => m.periodo !== 'ahora') : [];
  return (
    <Modal show={!!h} onHide={alCerrar} centered size="lg" aria-labelledby="historialTitulo">
      {h ? (
        <>
          <Modal.Header closeButton>
            <Modal.Title as="h5" className="fw-bold" id="historialTitulo"><i className="fas fa-clock-rotate-left text-warning me-2"></i>Historial de {registro.nombre}</Modal.Title>
          </Modal.Header>
          <Modal.Body>
            <div className="row g-3 text-center">
              <div className="col-6 col-md-3"><div className="historial-dato"><small>Socia desde</small><strong>{fecha(h.socia_desde)}</strong></div></div>
              <div className="col-6 col-md-3"><div className="historial-dato"><small>Fue socia</small><strong>{h.dias_socia ?? '—'} días</strong>{h.dias_socia >= 60 ? <span>unos {h.tiempo_socia}</span> : null}</div></div>
              <div className="col-6 col-md-3"><div className="historial-dato"><small>Sin venir</small><strong>{h.ausencia || 'Nunca vino'}</strong>{h.ultima_visita ? <span>última visita {fecha(h.ultima_visita)}</span> : null}</div></div>
              <div className="col-6 col-md-3"><div className="historial-dato"><small>Asistencias en total</small><strong>{h.total_asistencias}</strong></div></div>
            </div>
            {h.dias_sin_membresia ? (
              <p className="small text-muted mt-2 mb-0">De ese tiempo, estuvo <b>{h.dias_sin_membresia} días sin ninguna membresía</b>.</p>
            ) : null}
            <TablaMembresias titulo="Membresía con la que vuelve" lista={ahora} />
            <TablaMembresias titulo={ahora.length ? 'Membresías que tuvo antes de irse' : 'Membresías que tuvo'} lista={antes} />
          </Modal.Body>
          <Modal.Footer><button type="button" className="btn btn-gym text-white fw-bold" onClick={alCerrar}>Entendido</button></Modal.Footer>
        </>
      ) : null}
    </Modal>
  );
}

// Pitido corto sin archivos de audio
let audioCtx = null;
function sonar(resultado) {
  if (resultado === 'ya_registrada' || resultado === 'fuera_horario' || resultado === 'personal') return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.frequency.value = resultado === 'exito' ? 880 : 220;
    gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.35);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.35);
  } catch (e) { /* sin audio */ }
}

// Seguimiento suave: el servidor responde ~6 veces por segundo con la posición que tenía cada rostro cuando se
// tomó el cuadro (~200 ms antes). Si la persona camina, el recuadro quedaba atrás de la cara. Con dos respuestas
// seguidas se calcula hacia dónde y a qué velocidad va cada rostro (el servidor le da un id fijo) y, entre
// respuesta y respuesta, el recuadro se sigue moviendo así (60 veces por segundo). Solo cambia el dibujo:
// el reconocimiento usa el rostro del mismo cuadro en que se encontró.
const PREDICCION_MAX_MS = 350; // si el servidor tarda más, el recuadro se queda quieto (no se "escapa")

// previos: Map id -> { box, v, t }   ->   nuevo Map con la velocidad de cada rostro (px/ms, suavizada)
function seguir(previos, rostros, tomadoEn) {
  const nuevos = new Map();
  for (const r of rostros) {
    const p = previos.get(r.id);
    let v = [0, 0, 0, 0];
    if (p && tomadoEn > p.t) {
      const dt = tomadoEn - p.t;
      v = r.box.map((b, i) => 0.6 * ((b - p.box[i]) / dt) + 0.4 * p.v[i]);
    }
    nuevos.set(r.id, { ...r, v, t: tomadoEn });
  }
  return nuevos;
}

const predecir = (s, ahora) => {
  const dt = Math.min(Math.max(0, ahora - s.t), PREDICCION_MAX_MS);
  return s.box.map((b, i) => b + s.v[i] * dt);
};

// Recuadros y nombres sobre el video
function dibujar(canvas, { ancho, alto, rostros }) {
  if (canvas.width !== ancho) canvas.width = ancho;
  if (canvas.height !== alto) canvas.height = alto;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, ancho, alto);
  const k = ancho / 640; // los cuadros llegan en alta resolución: el texto y el borde crecen igual
  ctx.font = `bold ${Math.round(16 * k)}px Montserrat, Arial, sans-serif`;
  for (const r of rostros) {
    // El video se muestra en espejo (CSS); el lienzo no, para que el texto se lea bien
    const x1 = ancho - r.box[2];
    const y1 = r.box[1];
    const w = r.box[2] - r.box[0];
    const h = r.box[3] - r.box[1];
    const color = COLORES[r.estado] || COLORES.analizando;
    const etiqueta = r.estado === 'reconocido'
      ? `${r.nombre} (${Math.round(r.similitud * 100)}%)`
      : r.estado === 'desconocido' ? 'Desconocido' : 'Analizando...';
    ctx.strokeStyle = color;
    ctx.lineWidth = 3 * k;
    ctx.strokeRect(x1, y1, w, h);
    const anchoTexto = ctx.measureText(etiqueta).width + 12 * k;
    const yTexto = y1 > 26 * k ? y1 - 26 * k : y1 + h;
    ctx.fillStyle = color;
    ctx.fillRect(x1, yTexto, anchoTexto, 24 * k);
    ctx.fillStyle = '#fff';
    ctx.fillText(etiqueta, x1 + 6 * k, yTexto + 17 * k);
  }
}

export default function AsistenciaFacial({ sesion, ir }) {
  const video = useRef(null);
  const lienzo = useRef(null);
  const socket = useRef(null);
  const flujo = useRef(null);
  const activa = useRef(false);
  const escaneo = useRef(null);
  const contador = useRef(0);
  const seguidos = useRef({ ancho: 0, alto: 0, rostros: new Map() }); // última respuesta, con velocidad por rostro

  const [aviso, setAviso] = useState({ tipo: 'cargando', texto: 'Preparando el escáner...' }); // null = sin capa encima
  const [listo, setListo] = useState(false);
  const [camara, setCamara] = useState('apagada'); // apagada | iniciando | encendida
  const [estadisticas, setEstadisticas] = useState('');
  const [registros, setRegistros] = useState([]);
  const [registradas, setRegistradas] = useState(null);
  const [verHistorial, setVerHistorial] = useState(null);

  // Conexión con el servidor (con la sesión del personal) y librería de la cámara
  useEffect(() => {
    let vivo = true;
    cargarEscaneo().then(lib => { escaneo.current = lib; }).catch(e => setAviso({ tipo: 'error', texto: e.message }));
    setAviso({ tipo: 'cargando', texto: 'Conectando con el servidor...' });
    const s = io('/asistencia-facial', { transports: ['websocket'] });
    socket.current = s;
    s.on('listo', ({ registradas }) => {
      if (!vivo) return;
      setListo(true);
      setRegistradas(registradas);
      // Si la cámara ya estaba encendida (volvió la conexión), se quita el aviso de error
      if (activa.current) setAviso(null);
      else setAviso({ tipo: 'info', texto: 'Todo listo', detalle: 'Pulsa "Activar cámara" para empezar a registrar asistencias' });
    });
    s.on('error-motor', ({ mensaje }) => setAviso({ tipo: 'error', texto: mensaje }));
    s.on('connect_error', () => { setListo(false); setAviso({ tipo: 'error', texto: 'Se perdió la conexión con el servidor', detalle: 'Reintentando solo... no cierres esta pantalla' }); });
    s.on('disconnect', () => { setListo(false); if (activa.current) setEstadisticas('Reconectando...'); });
    s.on('asistencia', (ev) => {
      setRegistros(lista => {
        // "Ya se registró hoy": un solo cuadro por persona. Si la cámara la vuelve a ver, solo se ponen al día
        // la hora y el porcentaje, y el cuadro sube arriba.
        if (ev.resultado === 'ya_registrada') {
          const previo = lista.find(l => l.resultado === 'ya_registrada' && l.cliente_id === ev.cliente_id);
          if (previo) return [{ ...previo, ...ev }, ...lista.filter(l => l !== previo)];
        }
        return [{ ...ev, clave: ++contador.current }, ...lista].slice(0, 15);
      });
      sonar(ev.resultado);
    });
    return () => {
      vivo = false;

      activa.current = false;
      if (flujo.current) flujo.current.getTracks().forEach(t => t.stop());
      s.disconnect();
    };
  }, []);

  // Dibuja 60 veces por segundo con la posición estimada de cada rostro (ver seguir / predecir)
  function animar() {
    if (!activa.current) return;
    const { ancho, alto, rostros } = seguidos.current;
    if (lienzo.current && ancho) {
      const ahora = performance.now();
      dibujar(lienzo.current, { ancho, alto, rostros: [...rostros.values()].map(s => ({ ...s, box: predecir(s, ahora) })) });
    }
    requestAnimationFrame(animar);
  }

  async function bucle() {
    let cuadros = 0;
    let inicio = performance.now();
    seguidos.current = { ancho: 0, alto: 0, rostros: new Map() };
    requestAnimationFrame(animar);
    while (activa.current) {
      const v = video.current;
      if (!socket.current.connected || !v || !v.videoWidth) { await esperar(300); continue; }
      try {
        // Alta resolución (hasta 1280 px): el servidor detecta en 640 pero reconoce recortando el rostro de la
        // imagen grande, como un zoom digital. Así reconoce a más distancia (un rostro lejano tiene el doble de detalle).
        const tomadoEn = performance.now(); // momento del cuadro: desde aquí se estima cuánto se movió cada rostro
        const jpeg = await escaneo.current.capturar(v, 1280);
        const r = await socket.current.timeout(5000).emitWithAck('cuadro', await jpeg.arrayBuffer());
        if (!activa.current) break; // se apagó mientras el servidor procesaba: no dibujar
        if (r.ocupado) { await esperar(50); continue; }
        if (r.error) { await esperar(300); continue; }
        seguidos.current = { ancho: r.ancho, alto: r.alto, rostros: seguir(seguidos.current.rostros, r.rostros, tomadoEn) };
        cuadros++;
        const pasado = performance.now() - inicio;
        if (pasado > 1000) {
          setEstadisticas(`${(cuadros * 1000 / pasado).toFixed(1)} cuadros/s · ${r.ms} ms en servidor`);
          cuadros = 0; inicio = performance.now();
        }
      } catch (e) { await esperar(300); }
    }
  }

  function apagar() {
    activa.current = false;
    if (flujo.current) { flujo.current.getTracks().forEach(t => t.stop()); flujo.current = null; }
    if (video.current) video.current.srcObject = null;
    const c = lienzo.current;
    if (c) c.getContext('2d').clearRect(0, 0, c.width, c.height);
    setEstadisticas('');
    setAviso({ tipo: 'info', texto: 'La cámara está apagada', detalle: 'Pulsa "Activar cámara" cuando quieras registrar asistencias' });
    setCamara('apagada');
  }

  async function alternar() {
    if (camara === 'encendida') return apagar();
    if (!listo || !escaneo.current) return undefined;
    setCamara('iniciando');
    setAviso({ tipo: 'cargando', texto: 'Abriendo la cámara... acepta el permiso si el navegador lo pide' });
    try {
      flujo.current = await escaneo.current.abrirCamara(video.current);
    } catch (e) {
      setAviso({ tipo: 'error', texto: escaneo.current.mensajeErrorCamara(e) });
      setCamara('apagada');
      return undefined;
    }
    activa.current = true;
    setAviso(null);
    setCamara('encendida');
    bucle();
    return undefined;
  }

  const boton = camara === 'encendida'
    ? { clase: 'btn btn-danger text-white fw-bold shadow-sm', icono: 'fa-stop-circle', texto: 'Apagar cámara' }
    : camara === 'iniciando'
      ? { clase: 'btn btn-dark text-white fw-bold shadow-sm', icono: 'fa-spinner fa-spin', texto: 'Iniciando...' }
      : { clase: `btn ${listo ? 'btn-dark' : 'btn-gym'} text-white fw-bold shadow-sm`, icono: 'fa-power-off', texto: 'Activar cámara' };

  return (
    <Pagina titulo="Escáner de Asistencia Facial" icono="fa-camera" sesion={sesion} ir={ir}
      ayuda="La cámara reconoce el rostro de cada clienta y registra su ingreso sola. Si no la reconoce, márcala a mano en Asistencias.">
      <div className="row">
        {/* Cámara */}
        <div className="col-md-8 mb-4">
          <div className="card shadow-sm border-0">
            <div className="card-header bg-white border-0 pt-4 d-flex justify-content-between align-items-center">
              <h5 className="fw-bold m-0"><i className="fas fa-video text-danger me-2"></i>Cámara en Vivo <small id="live-stats" className="text-muted fw-normal ms-2" style={{ fontSize: '0.75rem' }}>{estadisticas}</small></h5>
              <button type="button" id="btn-toggle-camera" className={boton.clase} disabled={!listo || camara === 'iniciando'} onClick={alternar}>
                <i className={`fas ${boton.icono} me-2`}></i>{boton.texto}
              </button>
            </div>
            <div className="card-body">
              <div className="live-camera-container">
                {aviso ? (
                  <div id="loading-overlay">
                    {aviso.tipo === 'cargando' ? <div className="spinner-border text-light mb-3" role="status"></div> : null}
                    <h5 className={`aviso-titulo${aviso.tipo === 'error' ? ' error' : ''}`}>{aviso.texto}</h5>
                    {aviso.detalle ? <p className="aviso-detalle">{aviso.detalle}</p> : null}
                    {aviso.tipo !== 'cargando' && camara === 'apagada' ? (
                      <button type="button" id="btn-activar-centro" className="btn btn-gym btn-lg fw-bold mt-2 px-5 py-3" disabled={!listo} onClick={alternar}>
                        <i className="fas fa-power-off me-2"></i>Activar cámara
                      </button>
                    ) : null}
                    {registradas !== null && aviso.tipo === 'info' ? <small className="aviso-pequeno">{registradas} persona(s) con rostro registrado</small> : null}
                  </div>
                ) : null}
                <video id="video-live" ref={video} autoPlay muted playsInline></video>
                <canvas id="canvas-live" ref={lienzo}></canvas>
              </div>
            </div>
          </div>
        </div>

        {/* Asistencias recientes */}
        <div className="col-md-4 mb-4">
          <div className="card shadow-sm border-0 h-100">
            <div className="card-header bg-white border-0 pt-4">
              <h5 className="fw-bold m-0"><i className="fas fa-list-check text-success me-2"></i>Asistencias Recientes</h5>
            </div>
            <div className="card-body" style={{ backgroundColor: '#f8f9fa', overflowY: 'auto', maxHeight: '60vh' }}>
              {!registros.length ? (
                <div id="empty-logs" className="text-center text-muted mt-5">
                  <i className="fas fa-user-clock fa-3x mb-3 opacity-50"></i>
                  <p>Aquí aparecerán las clientas que vayan entrando</p>
                </div>
              ) : null}
              <div id="logs-container">
                {registros.map(l => {
                  const e = ESTILOS[l.resultado] || ESTILOS.error;
                  const detalle = l.resultado === 'exito' || l.resultado === 'ya_registrada' ? '' : ` - ${l.mensaje}`;
                  const hora = (l.hora ? new Date(l.hora) : new Date()).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: true });
                  return (
                    <div key={l.clave} className="log-item" style={{ padding: 15, borderBottom: '1px solid #eee' }}>
                      <div className="log-details">
                        <p className="log-name d-flex justify-content-between fw-bold mb-1" style={{ color: 'var(--gf-dark)' }}>
                          <span>{l.nombre}</span>
                          <span className="text-muted" style={{ fontSize: '0.8rem' }}>{Math.round(l.similitud * 100)}% seguro</span>
                        </p>
                        <p className={`log-meta ${e.clase} fw-bold mb-1`}><i className={`fas ${e.icono} me-1`}></i> {e.texto(l)}{detalle}</p>
                        {l.historial ? (
                          <div className="log-historial">
                            <i className={`fas ${l.historial.volvio ? 'fa-clock-rotate-left' : 'fa-snowflake'} me-1`}></i>
                            <span>{l.historial.resumen}</span>
                            <button type="button" className="btn btn-link btn-sm p-0 ms-1 fw-bold" onClick={() => setVerHistorial(l)}>Ver más</button>
                          </div>
                        ) : null}
                        <p className="log-meta"><i className="far fa-clock"></i> {hora}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
      <VentanaHistorial registro={verHistorial} alCerrar={() => setVerHistorial(null)} />
    </Pagina>
  );
}
