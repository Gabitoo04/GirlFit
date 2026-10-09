// ==========================================
// GIRL FIT - GESTIÓN DE CLIENTES Y FACIAL
// ==========================================

document.addEventListener('DOMContentLoaded', () => {
    cargarClientes();
    
    // Inicializar evento de form
    const formCliente = document.getElementById('formCliente');
    if (formCliente) {
        formCliente.addEventListener('submit', guardarCliente);
    }
});

// 1. Cargar la data de clientes
async function cargarClientes() {
    try {
        const response = await fetch('/api/clientes');
        const data = await response.json();
        
        const tbody = document.getElementById('tabla-clientes');
        if (!tbody) return;

        if (data.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" class="text-center">No hay clientes registrados</td></tr>';
            return;
        }

        window._clientesData = data; // Almacenar para poder editar luego
        
        tbody.innerHTML = data.map(c => {
            // Lógica del Badge de Registro Facial
            let badgeFacial = c.patrones_count > 0 
                ? `<span title="Facial Registrado"><i class="fas fa-camera fa-lg text-success"></i> <small class="fw-bold text-muted">(${c.patrones_count})</small></span>`
                : `<span title="Sin registro facial"><i class="fas fa-camera fa-lg text-secondary opacity-25"></i></span>`;
            
            let badgeHuella = c.huella_count > 0
                ? `<span title="Huella Registrada"><i class="fas fa-fingerprint fa-lg text-success"></i></span>`
                : `<span title="Sin huella"><i class="fas fa-fingerprint fa-lg text-secondary opacity-25"></i></span>`;

            // Nombre como literal JS seguro dentro de onclick (soporta apóstrofes, p. ej. D'Angelo)
            const nombreAttr = JSON.stringify(c.nombre).replace(/&/g, '&amp;').replace(/"/g, '&quot;');

            return `
            <tr class="align-middle">
                <td>${c.id}</td>
                <td class="fw-bold">${c.documento || '-'}</td>
                <td>${c.nombre}</td>
                <td>${c.telefono || '-'}</td>
                <td>${c.correo || '-'}</td>
                <td class="text-center">${badgeFacial}</td>
                  <td class="text-center">${badgeHuella}</td>
                <td style="white-space: nowrap;">
                    <button class="btn btn-sm btn-outline-primary me-1" onclick="editarCliente(${c.id})" title="Editar Datos">
                        <i class="fas fa-edit"></i>
                    </button>
                    <button class="btn btn-sm btn-outline-secondary me-1" onclick="abrirRegistroFacial(${c.id}, ${nombreAttr})" title="Agregar patrones faciales">
                        <i class="fas fa-camera"></i>
                    </button>
                    <button class="btn btn-sm btn-outline-success me-1" onclick="agregarHuellaCliente(${c.id}, ${nombreAttr})" title="Registrar Huella">
                        <i class="fas fa-fingerprint"></i>
                    </button>
                    <button class="btn btn-sm btn-outline-warning me-1" onclick="limpiarPatronesRapido(${c.id})" title="Restablecer Datos Biométricos">
                        <i class="fas fa-sync-alt"></i>
                    </button>
                    <button class="btn btn-sm btn-outline-danger" onclick="eliminarCliente(${c.id})" title="Eliminar Cliente">
                        <i class="fas fa-trash"></i>
                    </button>
                </td>
            </tr>
            `;
        }).join('');

        // Revisar si venimos de la inscripción rápida con petición de agregar fotos
        const urlParams = new URLSearchParams(window.location.search);
        const autoOpenId = urlParams.get('openFacial');
        if (autoOpenId && !window._facialModalOpened) {
            window._facialModalOpened = true; // Evitar que se abra de nuevo al recargar datos
            const cliente = window._clientesData.find(cl => cl.id == autoOpenId);
            if (cliente) {
                // Pequeño delay para asegurar que el DOM pintó todo
                setTimeout(() => {
                    abrirRegistroFacial(cliente.id, cliente.nombre);
                }, 300);
                // Limpiar la URL para que no se quede el parámetro
                window.history.replaceState({}, document.title, window.location.pathname);
            }
        }

    } catch (error) {
        console.error(error);
        const tbody = document.getElementById('tabla-clientes');
        if (tbody) tbody.innerHTML = '<tr><td colspan="7" class="text-center text-danger">Error cargando los datos</td></tr>';
    }
}

// 2. Filtrar Tabla
function filtrarTabla(inputId, tablaId) {
    const input = document.getElementById(inputId);
    if(!input) return;
    
    const filtro = input.value.toLowerCase();
    const filas = document.querySelectorAll(`#${tablaId} tr`);
    
    filas.forEach(fila => {
        const textoFila = fila.innerText.toLowerCase();
        fila.style.display = textoFila.includes(filtro) ? '' : 'none';
    });
}

// ==========================================
// MÓDULO CRUD BÁSICO
// ==========================================

function editarCliente(id) {
    const cliente = window._clientesData.find(c => c.id === id);
    if (!cliente) return;

    document.getElementById('formCliente').reset();
    document.getElementById('cliente_id').value = cliente.id;
    document.getElementById('documento').value = cliente.documento || '';
    document.getElementById('nombre').value = cliente.nombre;
    document.getElementById('telefono').value = cliente.telefono || '';
    document.getElementById('correo').value = cliente.correo || '';
    document.getElementById('direccion').value = cliente.direccion || '';
    
    document.getElementById('modalClienteLabel').innerText = 'Editar Cliente';
    const modal = new bootstrap.Modal(document.getElementById('modalCliente'));
    modal.show();
}

async function guardarCliente(e) {
    e.preventDefault();
    const id = document.getElementById('cliente_id').value;
    const datos = {
        documento: document.getElementById('documento').value,
        nombre: document.getElementById('nombre').value,
        telefono: document.getElementById('telefono').value,
        correo: document.getElementById('correo').value,
        direccion: document.getElementById('direccion').value
    };

    const url = id ? `/api/clientes/${id}` : '/api/clientes';
    const method = id ? 'PUT' : 'POST';

    try {
        const response = await fetch(url, {
            method: method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(datos)
        });
        const resultado = await response.json();

        if (response.ok) {
            bootstrap.Modal.getInstance(document.getElementById('modalCliente')).hide();
            cargarClientes();
        } else {
            Swal.fire('Atención', 'Error: ' + resultado.error, 'info');
        }
    } catch (error) {
        console.error(error);
        Swal.fire('Atención', 'Hubo un error al guardar el cliente.', 'error');
    }
}

async function eliminarCliente(id) {
    const confirmResult = await Swal.fire({
        title: 'Confirmación',
        text: '¿Estás seguro de que deseas eliminar este cliente?',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: 'var(--gf-pink)',
        cancelButtonColor: '#6c757d',
        confirmButtonText: 'Sí, eliminar'
    });
    if (!confirmResult.isConfirmed) return;

    try {
        const response = await fetch(`/api/clientes/${id}`, { method: 'DELETE' });
        if (response.ok) {
            Swal.fire('Eliminado', 'El cliente ha sido eliminado con éxito.', 'success');
            cargarClientes();
        } else {
            const res = await response.json();
            Swal.fire('Atención', res.error, 'error');
        }
    } catch (e) {
        Swal.fire('Atención', 'Error de conexión', 'error');
    }
}

// ==========================================
// MÓDULO DE RECONOCIMIENTO FACIAL (DEEP-SCAN)
// ==========================================

let isCameraActive = false;
let videoEl, canvasEl, currentClienteId;
let nuevosPatrones = [];
let streamReference = null;
let previewInterval = null;   // Dibujo de la malla en vivo
let escaneoInterval = null;   // Escaneo guiado en curso

// Precargar modelos al entrar a la página (silencioso)
(async function initFaceAPI() {
    try {
        await Promise.all([
            faceapi.nets.tinyFaceDetector.loadFromUri('/models'),
            faceapi.nets.faceLandmark68Net.loadFromUri('/models'),
            faceapi.nets.faceRecognitionNet.loadFromUri('/models')
        ]);
        console.log("Modelos IA cargados para gestión de clientes.");
    } catch (e) {
        console.error("Error cargando modelos IA:", e);
    }
})();

function abrirRegistroFacial(id, nombre) {
    currentClienteId = id;
    nuevosPatrones = [];
    document.getElementById('facial_cliente_id').value = id;
    document.getElementById('modalFacialLabel').innerText = `Registro Facial — ${nombre}`;
    
    document.getElementById('scan-success-msg').classList.add('d-none');
    document.getElementById('btn-capture').disabled = true;
    
    // Obtener la cantidad de patrones actuales para mostrar mensaje
    const cliente = window._clientesData.find(c => c.id === id);
    const count = cliente ? cliente.patrones_count : 0;
    document.getElementById('facial_info').innerHTML = `Este cliente tiene <b>${count} patrón(es) facial(es)</b> registrado(s).<br>Pulsa "Iniciar Cámara" para capturar más y mejorar el reconocimiento.`;
    
    const modal = new bootstrap.Modal(document.getElementById('modalFacial'));
    modal.show();
    
    // Si cierran el modal haciendo clic afuera, apagar cámara
    document.getElementById('modalFacial').addEventListener('hidden.bs.modal', detenerCamara, { once: true });
}

async function iniciarCamara() {
    if (isCameraActive) return;
    
    videoEl = document.getElementById('videoElement');
    canvasEl = document.getElementById('canvasElement');
    const statusEl = document.getElementById('camera-status');
    
    statusEl.innerHTML = '<i class="fas fa-spinner fa-spin me-2"></i> Iniciando...';
    
    try {
        streamReference = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
        videoEl.srcObject = streamReference;
        videoEl.style.display = 'block';
        
        videoEl.addEventListener('play', () => {
            isCameraActive = true;
            statusEl.style.display = 'none';
            document.getElementById('btn-capture').disabled = false;
            
            const displaySize = { width: videoEl.videoWidth, height: videoEl.videoHeight };
            faceapi.matchDimensions(canvasEl, displaySize);
            
            if (previewInterval) clearInterval(previewInterval);
            let previewOcupado = false;
            previewInterval = setInterval(async () => {
                // No solapar con el escaneo guiado ni con la detección anterior
                if (!isCameraActive || escaneoInterval || previewOcupado) return;
                previewOcupado = true;
                const detections = await faceapi.detectSingleFace(videoEl, new faceapi.TinyFaceDetectorOptions()).withFaceLandmarks().catch(() => null);
                previewOcupado = false;
                if (!isCameraActive || escaneoInterval) return;

                const ctx = canvasEl.getContext('2d');
                ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
                
                if (detections) {
                    const resizedDetections = faceapi.resizeResults(detections, displaySize);
                    faceapi.draw.drawDetections(canvasEl, resizedDetections);
                    faceapi.draw.drawFaceLandmarks(canvasEl, resizedDetections);
                }
            }, 100);
        }, { once: true });
    } catch (e) {
        statusEl.innerHTML = '<i class="fas fa-exclamation-triangle text-danger"></i> Sin permisos de cámara';
    }
}

function detenerCamara() {
    isCameraActive = false;
    if (previewInterval) { clearInterval(previewInterval); previewInterval = null; }
    if (escaneoInterval) { clearInterval(escaneoInterval); escaneoInterval = null; }
    const overlay = document.getElementById('scan-guided-overlay');
    if (overlay) { overlay.classList.add('d-none'); overlay.classList.remove('d-flex'); }
    if (canvasEl) canvasEl.getContext('2d').clearRect(0, 0, canvasEl.width, canvasEl.height);
    if (streamReference) {
        streamReference.getTracks().forEach(track => track.stop());
        streamReference = null;
    }
    if (videoEl) videoEl.style.display = 'none';
    const statusEl = document.getElementById('camera-status');
    if (statusEl) {
        statusEl.style.display = 'block';
        statusEl.innerText = 'Cámara inactiva';
    }
}

async function iniciarEscaneoGuiado() {
  if (!isCameraActive) {
    Swal.fire("Error", "Primero inicia la cámara", "error");
    return;
  }

  const btn = document.getElementById("btn-capture");
  btn.disabled = true;

  const pasos = [
    { id: "FRENTE", texto: "Mire fijamente al frente" },
    { id: "IZQUIERDA", texto: "Gire la cabeza a la izquierda" },
    { id: "DERECHA", texto: "Gire la cabeza a la derecha" },
    { id: "ARRIBA", texto: "Levante un poco la cabeza" },
    { id: "ABAJO", texto: "Baje un poco la cabeza" }
  ];

  const overlay = document.getElementById("scan-guided-overlay");
  const progressText = document.getElementById("scan-progress-text");
  overlay.classList.remove("d-none");
  overlay.classList.add("d-flex");

  let nuevosPatrones = [];
  let pasoActual = 0;
  let framesValidos = 0;
  let inicioPaso = Date.now();
  let ocupado = false;
  const TIEMPO_MAX_PASO = 5000; // Si la pose no se reconoce (gorra, lentes), se guarda igual
  const clienteId = currentClienteId; // Fijo: no cambia aunque se abra otro cliente
  progressText.innerText = "0% - " + pasos[0].texto;

  try {
    const scanInterval = escaneoInterval = setInterval(async () => {
      if (ocupado || escaneoInterval !== scanInterval) return;
      ocupado = true;
      const detection = await faceapi.detectSingleFace(videoEl, new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.4 }))
                                     .withFaceLandmarks()
                                     .withFaceDescriptor()
                                     .catch(e => { console.error(e); return null; });
      ocupado = false;
      // El escaneo fue cancelado (modal cerrado) mientras se detectaba
      if (escaneoInterval !== scanInterval || pasoActual >= pasos.length) return;

      if (detection) {
        const pts = detection.landmarks.positions;
        const nariz = pts[30]; 
        const orejaIzq = pts[0]; 
        const orejaDer = pts[16];
        const barbilla = pts[8];
        const ojoCentroY = (pts[36].y + pts[45].y) / 2; 

        const yawRatio = (nariz.x - orejaIzq.x) / ((orejaDer.x - nariz.x) || 1);
        const pitchRatio = (nariz.y - ojoCentroY) / ((barbilla.y - nariz.y) || 1);

        let poseDetectada = "FRENTE";
        if (yawRatio > 1.6) poseDetectada = "IZQUIERDA";
        else if (yawRatio < 0.6) poseDetectada = "DERECHA";
        else if (pitchRatio < 0.55) poseDetectada = "ARRIBA";
        else if (pitchRatio > 1.1) poseDetectada = "ABAJO";

        const tiempoAgotado = Date.now() - inicioPaso > TIEMPO_MAX_PASO;
        if (poseDetectada === pasos[pasoActual].id || tiempoAgotado) {
          progressText.innerText = "¡Bien! Mantén la pose (" + pasos[pasoActual].id + ")...";
          framesValidos++;

          if (framesValidos >= 2 || tiempoAgotado) {
            nuevosPatrones.push(Array.from(detection.descriptor));
            pasoActual++;
            framesValidos = 0;
            inicioPaso = Date.now();

            const porcentaje = Math.round((pasoActual / pasos.length) * 100);
            progressText.innerText = porcentaje + "% - Guardado";

            if (pasoActual >= pasos.length) {
              clearInterval(scanInterval);
              escaneoInterval = null;
              progressText.innerText = "100% · Guardando en servidor...";

              fetch("/api/clientes/" + clienteId + "/patrones", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ patrones: nuevosPatrones })
              }).then(res => res.json()).then(data => {
                if (data.success) {
                  document.getElementById("scan-success-msg").classList.remove("d-none");
                  document.getElementById("scan-success-msg").innerHTML = "<i class='fas fa-check-circle me-2'></i> ¡Se agregaron " + nuevosPatrones.length + " patrones 3D con éxito!";
                  setTimeout(() => {
                    document.getElementById("scan-success-msg").classList.add("d-none");
                    overlay.classList.add("d-none");
                    overlay.classList.remove("d-flex");
                  }, 3000);
                  cargarClientes();
                } else {
                  Swal.fire("Error", "No se guardaron los patrones", "error");
                }
              }).catch(err => {
                console.error(err);
                Swal.fire("Error", "Problema de conexión.", "error");
              }).finally(() => {
                btn.disabled = false;
                overlay.classList.remove("d-flex");
                overlay.classList.add("d-none");
              });
            }
          }
        } else {
          framesValidos = 0;
          progressText.innerText = Math.round((pasoActual / pasos.length) * 100) + "% - " + pasos[pasoActual].texto;
        }
      } else {
        framesValidos = 0;
        progressText.innerText = "No se detecta rostro. Acércate a la cámara.";
      }
    }, 200);

  } catch (err) {
    console.error(err);
    Swal.fire("Error", "Hubo un problema al detectar el rostro.", "error");
    btn.disabled = false;
  }
}

async function limpiarPatrones() {
    const res = await Swal.fire({
        title: 'Borrar Patrones',
        text: '¿Seguro que deseas eliminar el registro facial de este cliente para empezar de cero?',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#d33'
    });
    
    if (res.isConfirmed) {
        try {
            await fetch(`/api/clientes/${currentClienteId}/patrones`, { method: 'DELETE' });
            Swal.fire('Borrados', 'Patrones faciales eliminados.', 'success');
            cargarClientes();
            const modal = bootstrap.Modal.getInstance(document.getElementById('modalFacial'));
            if (modal) modal.hide();
        } catch (e) {
            Swal.fire('Error', 'Fallo de conexión', 'error');
        }
    }
}

// Registro de huella (simulado, igual que en Inscripción, hasta tener lector real)
async function agregarHuellaCliente(id, nombre) {
    const res = await Swal.fire({
        title: 'Registrar Huella',
        text: `¿${nombre} ha colocado el dedo en el sensor biométrico?`,
        icon: 'info',
        showCancelButton: true,
        confirmButtonText: 'Sí, capturar huella',
        cancelButtonText: 'Cancelar'
    });
    if (!res.isConfirmed) return;

    try {
        const response = await fetch(`/api/clientes/${id}/huellas`, { method: 'POST' });
        const data = await response.json();
        if (response.ok && data.success) {
            Swal.fire('Huella Registrada', 'La huella se asoció al cliente.', 'success');
            cargarClientes();
        } else {
            Swal.fire('Error', data.error || 'No se pudo registrar la huella', 'error');
        }
    } catch (e) {
        console.error(e);
        Swal.fire('Error', 'Fallo de conexión', 'error');
    }
}

async function limpiarPatronesRapido(id) {
    const res = await Swal.fire({
        title: 'Restablecer Biometría',
        text: '¿Qué datos biométricos deseas borrar de este cliente?',
        icon: 'question',
        showDenyButton: true,
        showCancelButton: true,
        confirmButtonColor: '#f192b9',
        denyButtonColor: '#6f42c1',
        cancelButtonColor: '#6c757d',
        confirmButtonText: '<i class="fas fa-camera"></i> Solo Rostro',
        denyButtonText: '<i class="fas fa-fingerprint"></i> Solo Huella',
        cancelButtonText: 'Cancelar'
    });
    
    if (res.isConfirmed) {
        try {
            const r = await fetch(`/api/clientes/${id}/patrones`, { method: 'DELETE' });
            if (!r.ok) throw new Error((await r.json()).error);
            Swal.fire('Restablecido', 'El rostro ha sido borrado exitosamente.', 'success');
            cargarClientes();
        } catch (e) {
            console.error(e);
            Swal.fire('Error', e.message || 'Ocurrió un problema', 'error');
        }
    } else if (res.isDenied) {
        try {
            const r = await fetch(`/api/clientes/${id}/huellas`, { method: 'DELETE' });
            if (!r.ok) throw new Error((await r.json()).error);
            Swal.fire('Restablecido', 'La huella ha sido borrada exitosamente.', 'success');
            cargarClientes();
        } catch (e) {
            console.error(e);
            Swal.fire('Error', e.message || 'Ocurrió un problema', 'error');
        }
    }
}
