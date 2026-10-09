// =============================================
// GIRL FIT - ASISTENCIA FACIAL LIVE (DASHBOARD)
// =============================================

let faceMatcher = null;
let isCameraActive = false;
let scanning = false;
let detectionCooldowns = {};
let mediaStream = null;
let scanInterval = null;
let isSystemReady = false;

const videoEl = document.getElementById("video-live");
const canvasEl = document.getElementById("canvas-live");
const statusEl = document.getElementById("scan-status");
const logsContainer = document.getElementById("logs-container");
const emptyLogs = document.getElementById("empty-logs");
const btnToggle = document.getElementById("btn-toggle-camera");

document.addEventListener("DOMContentLoaded", initLiveSystem);

async function initLiveSystem() {
    try {
        const username = localStorage.getItem("girlfit_userName") || "Administrador";
        const profile = localStorage.getItem("girlfit_userProfile") || "Recepción";
        const nameEl = document.querySelector(".user-display-name");
        if(nameEl) nameEl.textContent = username;
        const profEl = document.getElementById("user-display-profile");
        if(profEl) profEl.textContent = profile;

        await Promise.all([
            faceapi.nets.tinyFaceDetector.loadFromUri("/models"),
            faceapi.nets.faceLandmark68Net.loadFromUri("/models"),
            faceapi.nets.faceRecognitionNet.loadFromUri("/models")
        ]);
        
        const res = await fetch("/api/asistencias/patrones");
        const data = await res.json();
        
        if (data.length === 0) {
            document.getElementById("loading-overlay").innerHTML = "<h5>No hay rostros registrados</h5>";
            return;
        }

        const labeledDescriptors = [];
        for (const cliente of data) {
            if (!cliente.patrones || cliente.patrones.length === 0) continue;
            const tensores = cliente.patrones.map(arr => new Float32Array(arr));
            labeledDescriptors.push(new faceapi.LabeledFaceDescriptors(`${cliente.cliente_id}|||${cliente.nombre}`, tensores));
        }

        // Distancia máxima ajustada a 0.40 (más estricto) para evitar falsos positivos
        faceMatcher = new faceapi.FaceMatcher(labeledDescriptors, 0.48); 
        
        isSystemReady = true;
        if (btnToggle) {
            btnToggle.disabled = false;
            btnToggle.className = "btn btn-dark text-white fw-bold shadow-sm";
        }
        document.getElementById("loading-overlay").innerHTML = "<h5>Sistema Listo.<br><small class=\"text-muted\">Presione \"Activar Cámara\" para iniciar</small></h5>";
        
    } catch (e) {
        console.error(e);
        document.getElementById("loading-overlay").innerHTML = "<h5 class=\"text-danger\">Error cargando IA</h5>";
    }
}

window.toggleCamera = async function() {
    if (!isSystemReady) return;
    
    if (isCameraActive) {
        isCameraActive = false;
        
        if (scanInterval) {
            const ctx = canvasEl.getContext('2d');
            ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
            clearInterval(scanInterval);
            scanInterval = null;
        }
        
        if (mediaStream) {
            mediaStream.getTracks().forEach(track => track.stop());
            mediaStream = null;
        }
        
        videoEl.srcObject = null;
        const ctx = canvasEl.getContext("2d");
        ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
        
        document.getElementById("loading-overlay").classList.remove("d-none");
        document.getElementById("loading-overlay").innerHTML = "<h5>Cámara Desactivada</h5>";
        statusEl.innerHTML = "Cámara apagada";
        
        if (btnToggle) {
            btnToggle.innerHTML = "<i class=\"fas fa-power-off me-2\"></i>Activar Cámara";
            btnToggle.className = "btn btn-dark text-white fw-bold shadow-sm";
        }
    } else {
        if (btnToggle) {
            btnToggle.disabled = true;
            btnToggle.innerHTML = "<i class=\"fas fa-spinner fa-spin me-2\"></i>Iniciando...";
        }
        
        document.getElementById("loading-overlay").classList.remove("d-none");
        document.getElementById("loading-overlay").innerHTML = "<div class=\"spinner-border text-light mb-3\" role=\"status\"></div><h5>Accediendo a la cámara...</h5>";
        
        try {
            mediaStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } });
            videoEl.srcObject = mediaStream;
            
            videoEl.onplay = () => {
                isCameraActive = true;
                document.getElementById("loading-overlay").classList.add("d-none");
                statusEl.innerHTML = "<i class=\"fas fa-circle text-success blink me-2\"></i>Escaneando en vivo...";
                
                const displaySize = { width: videoEl.clientWidth, height: videoEl.clientHeight };
                faceapi.matchDimensions(canvasEl, displaySize);
                
                if (scanInterval) clearInterval(scanInterval);
                
                scanInterval = setInterval(async () => {
                    if (!isCameraActive || scanning) return;
                    scanning = true;
                    
                    try {
                        const detections = await faceapi.detectAllFaces(videoEl, new faceapi.TinyFaceDetectorOptions({ scoreThreshold: 0.4 }))
                                                       .withFaceLandmarks()
                                                       .withFaceDescriptors();
                        
                        // Se apagó la cámara mientras se detectaba: no volver a dibujar
                        if (!isCameraActive) { scanning = false; return; }

                        const ctx = canvasEl.getContext("2d");
                        ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);

                        if (detections && detections.length > 0) {
                            const resizedDetections = faceapi.resizeResults(detections, displaySize);
                            
                            for (const detection of resizedDetections) {
                                const bestMatch = faceMatcher.findBestMatch(detection.descriptor);
                                
                                let labelText = "Desconocido";
                                let boxColor = "rgba(255, 0, 0, 0.8)";
                                
                                if (bestMatch.label !== "unknown") {
                                    const [idStr, nombre] = bestMatch.label.split("|||");
                                    labelText = nombre;
                                    boxColor = "rgba(40, 167, 69, 0.8)";
                                    
                                    const similitud = Math.round((1 - bestMatch.distance) * 100);
                                    
                                    const origBox = detection.detection.box;
                                    const box = { x: canvasEl.width - origBox.x - origBox.width, y: origBox.y, width: origBox.width, height: origBox.height };
                                    const drawBox = new faceapi.draw.DrawBox(box, { 
                                        label: `${nombre} (${similitud}%)`,
                                        lineWidth: 2,
                                        boxColor: boxColor
                                    });
                                    drawBox.draw(canvasEl);

                                    procesarIngreso(idStr, nombre, similitud);
                                } else {
                                    const origBox = detection.detection.box;
                                    const box = { x: canvasEl.width - origBox.x - origBox.width, y: origBox.y, width: origBox.width, height: origBox.height };
                                    const drawBox = new faceapi.draw.DrawBox(box, { 
                                        label: "Desconocido",
                                        lineWidth: 2,
                                        boxColor: boxColor
                                    });
                                    drawBox.draw(canvasEl);
                                }
                            }
                        }
                    } catch(e) {
                        console.error("Error detectando rostros:", e);
                    }
                    
                    scanning = false;
                }, 150);
            };
            
            if (btnToggle) {
                btnToggle.disabled = false;
                btnToggle.innerHTML = "<i class=\"fas fa-stop-circle me-2\"></i>Desactivar Cámara";
                btnToggle.className = "btn btn-danger text-white fw-bold shadow-sm";
            }
        } catch (err) {
            console.error(err);
            document.getElementById("loading-overlay").innerHTML = "<h5 class=\"text-danger\">No se pudo acceder a la cámara</h5>";
            if (btnToggle) {
                btnToggle.disabled = false;
                btnToggle.innerHTML = "<i class=\"fas fa-power-off me-2\"></i>Activar Cámara";
            }
        }
    }
};

async function procesarIngreso(clienteId, nombre, similitud) {
    const ahora = Date.now();
    // Prevenir spam: 5 minutos de espera (300000 ms) antes de volver a leer el mismo rostro en la sesión actual
    if (detectionCooldowns[clienteId] && (ahora - detectionCooldowns[clienteId]) < 300000) return; 
    
    detectionCooldowns[clienteId] = ahora;
    
    // UI Log entry inmediato en estado procesando
    const logId = agregarLog(nombre, similitud, 'PENDIENTE');

    try {
        const res = await fetch('/api/asistencias/registrar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ cliente_id: clienteId, metodo: 'Facial' })
        });
        const data = await res.json();
        
        if (data.success) {
            actualizarLog(logId, 'DETECTADO', 'success', data.mensaje);
            document.getElementById('sound-success').play().catch(e=>{});
        } else if (data.yaRegistrado) {
            actualizarLog(logId, 'YA REGISTRADA HOY', 'info', '');
        } else {
            actualizarLog(logId, 'DENEGADO', 'error', data.error);
            document.getElementById('sound-error').play().catch(e=>{});
            // Errores que no dependen de la clienta (sesión vencida, servidor): permitir reintento
            if (res.status === 401 || res.status >= 500) delete detectionCooldowns[clienteId];
        }
    } catch (err) {
        actualizarLog(logId, 'ERROR', 'error', 'Fallo de conexión');
        delete detectionCooldowns[clienteId]; // Reintentar en la próxima detección
    }
}


let contadorLogs = 0;

function escaparHTML(texto) {
    const div = document.createElement('div');
    div.textContent = texto == null ? '' : String(texto);
    return div.innerHTML;
}

// Devuelve el id del log para actualizarlo cuando responda el servidor
function agregarLog(nombre, similitud, estadoInicial) {
    if (emptyLogs) emptyLogs.style.display = 'none';
    const logId = 'log-' + (++contadorLogs);

    const timeStr = new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', hour12: true });
    const dateStr = new Date().toLocaleDateString('es-ES', { day: '2-digit', month: 'short' });
    const logHTML = `
        <div class="log-item" id="${logId}" style="padding: 15px; border-bottom: 1px solid #eee;">
            <div class="log-details">
                <p class="log-name d-flex justify-content-between fw-bold mb-1" style="color: var(--gf-dark);">
                    <span>${escaparHTML(nombre)}</span>
                    <span class="text-muted" style="font-size:0.8rem">${similitud}%</span>
                </p>
                <p class="log-meta text-warning fw-bold mb-1 status-text"><i class="fas fa-spinner fa-spin me-1"></i> ${estadoInicial}</p>
                <p class="log-meta"><i class="far fa-clock"></i> ${timeStr} · <i class="far fa-calendar"></i> ${dateStr}</p>
            </div>
        </div>
    `;
    
    logsContainer.insertAdjacentHTML('afterbegin', logHTML);
    
    // Limitar a 10 logs visibles
    while (logsContainer.querySelectorAll('.log-item').length > 10) {
        const items = logsContainer.querySelectorAll('.log-item');
        items[items.length - 1].remove();
    }
    return logId;
}


function actualizarLog(logId, texto, tipo, detalle) {
    const log = document.getElementById(logId);
    if (!log) return; // Ya salió de la lista visible

    log.classList.add(tipo); // 'success', 'info' o 'error'

    const statusText = log.querySelector('.status-text');
    const det = escaparHTML(detalle || '');
    if (tipo === 'success') {
        statusText.className = 'log-meta status-text text-success fw-bold mb-1';
        statusText.innerHTML = `<i class="fas fa-eye me-1"></i> ${texto} <span class="fw-normal text-muted ms-2">${det}</span>`;
    } else if (tipo === 'info') {
        statusText.className = 'log-meta status-text text-info fw-bold mb-1';
        statusText.innerHTML = `<i class="fas fa-check-double me-1"></i> ${texto}`;
    } else {
        statusText.className = 'log-meta status-text text-danger fw-bold mb-1';
        statusText.innerHTML = `<i class="fas fa-times-circle me-1"></i> ${texto} - ${det}`;
    }
}

