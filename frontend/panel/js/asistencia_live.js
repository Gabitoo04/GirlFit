// =============================================
// GIRL FIT - ASISTENCIA FACIAL LIVE (WebSocket)
// =============================================
// El navegador solo captura cuadros y dibuja. El servidor detecta, sigue y reconoce
// los rostros y registra la asistencia (backend/src/sockets/asistenciaFacial.js).
// Control de flujo: el siguiente cuadro se envía cuando llega la respuesta del anterior.

const videoEl = document.getElementById("video-live");
const canvasEl = document.getElementById("canvas-live");
const overlayEl = document.getElementById("loading-overlay");
const logsContainer = document.getElementById("logs-container");
const emptyLogs = document.getElementById("empty-logs");
const btnToggle = document.getElementById("btn-toggle-camera");
const statsEl = document.getElementById("live-stats");

let socket = null;
let sistemaListo = false;
let camaraActiva = false;
let mediaStream = null;
let contadorLogs = 0;

const COLORES = {
    reconocido: "rgba(40, 167, 69, 0.95)",
    analizando: "rgba(255, 193, 7, 0.95)",
    desconocido: "rgba(220, 53, 69, 0.95)"
};

const esperar = (ms) => new Promise(r => setTimeout(r, ms));

function mostrarOverlay(html) {
    overlayEl.classList.remove("d-none");
    overlayEl.innerHTML = html;
}

document.addEventListener("DOMContentLoaded", conectar);

function conectar() {
    mostrarOverlay('<div class="spinner-border text-light mb-3" role="status"></div><h5>Conectando con el servidor...</h5>');
    socket = io("/asistencia-facial", { transports: ["websocket"] });

    socket.on("listo", ({ registradas }) => {
        sistemaListo = true;
        btnToggle.disabled = false;
        if (!camaraActiva) {
            btnToggle.className = "btn btn-dark text-white fw-bold shadow-sm";
            mostrarOverlay(`<h5>Sistema listo · ${registradas} clienta(s) registrada(s)<br><small class="text-muted">Presione "Activar Cámara" para iniciar</small></h5>`);
        } else {
            // Volvió la conexión con la cámara encendida: se quita el aviso de error
            overlayEl.classList.add("d-none");
        }
    });

    socket.on("error-motor", ({ mensaje }) => {
        mostrarOverlay(`<h5 class="text-danger">${escaparHTML(mensaje)}</h5>`);
    });

    socket.on("connect_error", () => {
        sistemaListo = false;
        btnToggle.disabled = true;
        mostrarOverlay(`<h5 class="text-danger">Se perdió la conexión con el servidor<br><small class="text-muted">Reintentando solo... no cierres esta pantalla</small></h5>`);
    });

    socket.on("disconnect", () => {
        sistemaListo = false;
        if (camaraActiva) statsEl.textContent = "Reconectando...";
    });

    socket.on("asistencia", (evento) => {
        agregarLog(evento);
        sonar(evento.resultado);
    });
}

window.toggleCamera = async function() {
    if (camaraActiva) return apagarCamara();
    if (!sistemaListo) return;

    btnToggle.disabled = true;
    btnToggle.innerHTML = '<i class="fas fa-spinner fa-spin me-2"></i>Iniciando...';
    mostrarOverlay('<div class="spinner-border text-light mb-3" role="status"></div><h5>Accediendo a la cámara...</h5>');

    try {
        mediaStream = await EscaneoFacial.abrirCamara(videoEl);
    } catch (e) {
        console.error(e);
        mostrarOverlay(`<h5 class="text-danger">${escaparHTML(EscaneoFacial.mensajeErrorCamara(e))}</h5>`);
        btnToggle.disabled = false;
        btnToggle.innerHTML = '<i class="fas fa-power-off me-2"></i>Activar Cámara';
        return;
    }

    camaraActiva = true;
    overlayEl.classList.add("d-none");
    btnToggle.disabled = false;
    btnToggle.innerHTML = '<i class="fas fa-stop-circle me-2"></i>Desactivar Cámara';
    btnToggle.className = "btn btn-danger text-white fw-bold shadow-sm";
    bucleEscaneo();
};

function apagarCamara() {
    camaraActiva = false;
    if (mediaStream) { mediaStream.getTracks().forEach(t => t.stop()); mediaStream = null; }
    videoEl.srcObject = null;
    canvasEl.getContext("2d").clearRect(0, 0, canvasEl.width, canvasEl.height);
    statsEl.textContent = "";
    mostrarOverlay("<h5>Cámara Desactivada</h5>");
    btnToggle.innerHTML = '<i class="fas fa-power-off me-2"></i>Activar Cámara';
    btnToggle.className = "btn btn-dark text-white fw-bold shadow-sm";
}

// Envía un cuadro, espera la respuesta y repite. Nunca hay cuadros en cola.
async function bucleEscaneo() {
    let cuadros = 0, inicioVentana = performance.now();
    while (camaraActiva) {
        if (!socket.connected || !videoEl.videoWidth) { await esperar(300); continue; }
        try {
            const jpeg = await EscaneoFacial.capturar(videoEl, 640);
            const respuesta = await socket.timeout(5000).emitWithAck("cuadro", await jpeg.arrayBuffer());
            if (!camaraActiva) break; // se apagó mientras el servidor procesaba: no dibujar
            if (respuesta.ocupado) { await esperar(50); continue; }
            if (respuesta.error) { console.warn(respuesta.error); await esperar(300); continue; }

            dibujar(respuesta);
            cuadros++;
            const transcurrido = performance.now() - inicioVentana;
            if (transcurrido > 1000) {
                statsEl.textContent = `${(cuadros * 1000 / transcurrido).toFixed(1)} cuadros/s · ${respuesta.ms} ms en servidor`;
                cuadros = 0; inicioVentana = performance.now();
            }
        } catch (e) {
            console.warn("Cuadro sin respuesta:", e.message);
            await esperar(300);
        }
    }
}

function dibujar({ ancho, alto, rostros }) {
    canvasEl.width = ancho;
    canvasEl.height = alto;
    canvasEl.style.objectFit = "cover"; // mismo encuadre que el video
    const ctx = canvasEl.getContext("2d");
    ctx.clearRect(0, 0, ancho, alto);
    ctx.font = "bold 16px Montserrat, Arial, sans-serif";

    for (const r of rostros) {
        // El video se muestra en espejo (CSS); el canvas no, para que el texto se lea bien.
        const x1 = ancho - r.box[2];
        const y1 = r.box[1];
        const w = r.box[2] - r.box[0];
        const h = r.box[3] - r.box[1];
        const color = COLORES[r.estado] || COLORES.analizando;
        const etiqueta = r.estado === "reconocido"
            ? `${r.personal ? "Personal · " : ""}${r.nombre} (${Math.round(r.similitud * 100)}%)`
            : r.estado === "desconocido" ? "Desconocido" : "Analizando...";

        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        ctx.strokeRect(x1, y1, w, h);

        const anchoTexto = ctx.measureText(etiqueta).width + 12;
        const yTexto = y1 > 26 ? y1 - 26 : y1 + h;
        ctx.fillStyle = color;
        ctx.fillRect(x1, yTexto, anchoTexto, 24);
        ctx.fillStyle = "#fff";
        ctx.fillText(etiqueta, x1 + 6, yTexto + 17);
    }
}

// ===== Registro visual de asistencias (los eventos vienen del servidor) =====

function agregarLog({ nombre, similitud, resultado, mensaje, hora, personal, tipo }) {
    if (emptyLogs) emptyLogs.style.display = "none";
    const fecha = hora ? new Date(hora) : new Date();
    const timeStr = fecha.toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", hour12: true });
    const estilos = {
        exito: { clase: "text-success", icono: "fa-check-circle", texto: "INGRESO REGISTRADO" },
        ya_registrada: { clase: "text-info", icono: "fa-check-double", texto: personal ? (tipo === "turno_terminado" ? "PERSONAL · TURNO TERMINADO" : "PERSONAL · EN TURNO") : "YA REGISTRADA HOY" },
        fuera_horario: { clase: "text-warning", icono: "fa-hourglass-end", texto: "FUERA DE HORARIO" },
        personal: { clase: "text-primary", icono: "fa-id-badge", texto: "PERSONAL · ENTRADA" },
        denegado: { clase: "text-danger", icono: "fa-times-circle", texto: "DENEGADO" },
        error: { clase: "text-danger", icono: "fa-exclamation-triangle", texto: "ERROR" }
    };
    const e = estilos[resultado] || estilos.error;
    const detalle = personal && mensaje ? ` - ${escaparHTML(mensaje)}` : resultado === "exito" || resultado === "ya_registrada" ? "" : ` - ${escaparHTML(mensaje)}`;

    logsContainer.insertAdjacentHTML("afterbegin", `
        <div class="log-item" id="log-${++contadorLogs}" style="padding: 15px; border-bottom: 1px solid #eee;">
            <div class="log-details">
                <p class="log-name d-flex justify-content-between fw-bold mb-1" style="color: var(--gf-dark);">
                    <span>${escaparHTML(nombre)}</span>
                    <span class="text-muted" style="font-size:0.8rem">${Math.round(similitud * 100)}%</span>
                </p>
                <p class="log-meta ${e.clase} fw-bold mb-1"><i class="fas ${e.icono} me-1"></i> ${e.texto}${detalle}</p>
                <p class="log-meta"><i class="far fa-clock"></i> ${timeStr}</p>
            </div>
        </div>
    `);
    while (logsContainer.querySelectorAll(".log-item").length > 15) {
        const items = logsContainer.querySelectorAll(".log-item");
        items[items.length - 1].remove();
    }
}

// Pitido corto sin archivos de audio (los <audio> que usaba la versión anterior no existían)
let audioCtx = null;
function sonar(resultado) {
    if (resultado === "ya_registrada" || resultado === "fuera_horario") return;
    try {
        audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.frequency.value = resultado === "exito" || resultado === "personal" ? 880 : 220;
        gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.35);
        osc.connect(gain).connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.35);
    } catch (e) { /* sin audio */ }
}
