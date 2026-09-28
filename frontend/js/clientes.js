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
                ? `<span class="badge rounded-pill" style="background-color: var(--gf-pink); color: #333;" title="Facial Registrado"><i class="fas fa-camera"></i> Registrado (${c.patrones_count})</span>`
                : `<span class="badge bg-secondary rounded-pill"><i class="fas fa-times"></i> No</span>`;
            
            let badgeHuella = c.huella_count > 0
                ? `<span class="badge rounded-pill" style="background-color: #6f42c1; color: white;" title="Huella Registrada"><i class="fas fa-fingerprint"></i> Registrado</span>`
                : `<span class="badge bg-secondary rounded-pill"><i class="fas fa-times"></i> No</span>`;

            return `
            <tr class="align-middle">
                <td>${c.id}</td>
                <td class="fw-bold">${c.documento || '-'}</td>
                <td>${c.nombre}</td>
                <td>${c.telefono || '-'}</td>
                <td>${c.correo || '-'}</td>
                <td class="text-center">${badgeFacial}</td>
                  <td class="text-center">${badgeHuella}</td>
                <td>
                    <button class="btn btn-sm btn-outline-primary me-1" onclick="editarCliente(${c.id})" title="Editar Datos">
                        <i class="fas fa-edit"></i>
                    </button>
                    <button class="btn btn-sm btn-outline-secondary me-1" onclick="abrirRegistroFacial(${c.id}, '${c.nombre}')" title="Agregar patrones faciales">
                        <i class="fas fa-camera"></i>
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
            
            setInterval(async () => {
                if (!isCameraActive) return;
                const detections = await faceapi.detectSingleFace(videoEl, new faceapi.TinyFaceDetectorOptions()).withFaceLandmarks();
                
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
    Swal.fire('Error', 'Primero inicia la cámara', 'error');
    return;
  }

  const btn = document.getElementById('btn-capture');
  btn.disabled = true;

  const pasos = [
    { texto: 'Mire de frente', frames: 3 },
    { texto: 'Mire a la izquierda', frames: 3 },
    { texto: 'Mire a la derecha', frames: 3 },
    { texto: 'Mire ligeramente arriba o abajo', frames: 3 }
  ];

  const overlay = document.getElementById('scan-guided-overlay');
  const progressText = document.getElementById('scan-progress-text');
  overlay.classList.remove('d-none');
  overlay.classList.add('d-flex');

  let nuevosPatrones = [];
  let totalFrames = pasos.reduce((acc, p) => acc + p.frames, 0);
  let framesCapturados = 0;

  try {
    for (let i = 0; i < pasos.length; i++) {
      const paso = pasos[i];
      progressText.innerText = `0% · ${i+1}/4 — ${paso.texto}`;
      
      // Dar tiempo para acomodarse
      await new Promise(r => setTimeout(r, 1500));

      for (let f = 0; f < paso.frames; f++) {
        const detection = await faceapi.detectSingleFace(videoEl, new faceapi.TinyFaceDetectorOptions())
                                       .withFaceLandmarks()
                                       .withFaceDescriptor();
        if (detection) {
          nuevosPatrones.push(Array.from(detection.descriptor));
          framesCapturados++;
          const porcentaje = Math.round((framesCapturados / totalFrames) * 100);
          progressText.innerText = `${porcentaje}% · ${i+1}/4 — ${paso.texto}`;
          
          // Efecto visual flash
          canvasEl.style.backgroundColor = 'rgba(255,255,255,0.3)';
          setTimeout(() => { canvasEl.style.backgroundColor = 'transparent'; }, 100);
        }
        await new Promise(r => setTimeout(r, 400));
      }
    }

    if (nuevosPatrones.length === 0) {
      Swal.fire('Atención', 'No se detectó el rostro con claridad en los pasos.', 'warning');
      btn.disabled = false;
      overlay.classList.add('d-none');
      overlay.classList.remove('d-flex');
      return;
    }

    progressText.innerText = '100% · Guardando datos...';
    const res = await fetch(`/api/clientes/${currentClienteId}/patrones`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ patrones: nuevosPatrones })
    });

    const data = await res.json();
    if (data.success) {
      document.getElementById('scan-success-msg').classList.remove('d-none');
      document.getElementById('scan-success-msg').innerHTML = `<i class="fas fa-check-circle me-2"></i> ¡Se agregaron ${nuevosPatrones.length} patrones guiados con éxito!`;
      setTimeout(() => {
        document.getElementById('scan-success-msg').classList.add('d-none');
        overlay.classList.add('d-none');
      }, 4000);
      cargarClientes();
    } else {
      Swal.fire('Error', 'No se guardaron los patrones', 'error');
    }
  } catch (err) {
    console.error(err);
    Swal.fire('Error', 'Hubo un problema al detectar el rostro.', 'error');
  }

  btn.disabled = false;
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
            await fetch(`/api/clientes/${id}/patrones`, { method: 'DELETE' });
            Swal.fire('Restablecido', 'El rostro ha sido borrado exitosamente.', 'success');
            cargarClientes();
        } catch (e) {
            console.error(e);
            Swal.fire('Error', 'Ocurrió un problema', 'error');
        }
    } else if (res.isDenied) {
        try {
            await fetch(`/api/clientes/${id}/huellas`, { method: 'DELETE' });
            Swal.fire('Restablecido', 'La huella ha sido borrada exitosamente.', 'success');
            cargarClientes();
        } catch (e) {
            console.error(e);
            Swal.fire('Error', 'Ocurrió un problema', 'error');
        }
    }
}
