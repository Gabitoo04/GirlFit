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
                : c.patrones_antiguos > 0
                    ? `<span title="Registrado con el sistema anterior: volver a escanear"><i class="fas fa-camera fa-lg text-warning"></i> <small class="fw-bold text-warning">Re-escanear</small></span>`
                    : `<span title="Sin registro facial"><i class="fas fa-camera fa-lg text-secondary opacity-25"></i></span>`;
            
            let badgeHuella = c.huella_count > 0
                ? `<span title="Huella Registrada"><i class="fas fa-fingerprint fa-lg text-success"></i></span>`
                : `<span title="Sin huella"><i class="fas fa-fingerprint fa-lg text-secondary opacity-25"></i></span>`;

            // Nombre como literal JS seguro dentro de onclick (soporta apóstrofes, p. ej. D'Angelo)
            const nombreAttr = JSON.stringify(c.nombre).replace(/&/g, '&amp;').replace(/"/g, '&quot;');

            return `
            <tr class="align-middle">
                <td>${c.id}</td>
                <td class="fw-bold">${escaparHTML(c.documento || '-')}</td>
                <td>${escaparHTML(c.nombre)}</td>
                <td>${escaparHTML(c.telefono || '-')}</td>
                <td>${escaparHTML(c.correo || '-')}</td>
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
// MÓDULO DE RECONOCIMIENTO FACIAL (motor del servidor, ver js/escaneoFacial.js)
// ==========================================

let isCameraActive = false;
let currentClienteId = null;
let streamReference = null;
let controlEscaneo = null;

function abrirRegistroFacial(id, nombre) {
    currentClienteId = id;
    document.getElementById('facial_cliente_id').value = id;
    document.getElementById('modalFacialLabel').innerText = `Registro Facial — ${nombre}`;

    document.getElementById('scan-success-msg').classList.add('d-none');
    document.getElementById('btn-capture').disabled = true;

    const cliente = window._clientesData.find(c => c.id === id);
    const count = cliente ? cliente.patrones_count : 0;
    const antiguos = cliente ? cliente.patrones_antiguos : 0;
    let info = `Este cliente tiene <b>${count} patrón(es) facial(es)</b> registrado(s).`;
    if (antiguos > 0 && count === 0) info += `<br><span class="text-danger fw-bold">Sus ${antiguos} patrones son del sistema anterior: hay que volver a escanearlo para que sea reconocido.</span>`;
    document.getElementById('facial_info').innerHTML = info + '<br>Pulsa "Iniciar Cámara" para capturar más y mejorar el reconocimiento. Si suele venir con gorra, escanéalo también con gorra.';

    const modal = new bootstrap.Modal(document.getElementById('modalFacial'));
    modal.show();

    // Si cierran el modal haciendo clic afuera, apagar cámara
    document.getElementById('modalFacial').addEventListener('hidden.bs.modal', detenerCamara, { once: true });
}

async function iniciarCamara() {
    if (isCameraActive) return;
    const videoEl = document.getElementById('videoElement');
    const statusEl = document.getElementById('camera-status');
    statusEl.style.display = 'block';
    statusEl.innerHTML = '<i class="fas fa-spinner fa-spin me-2"></i> Iniciando cámara...';

    try {
        streamReference = await EscaneoFacial.abrirCamara(videoEl);
        videoEl.style.display = 'block';
    } catch (e) {
        console.error('Error de cámara:', e);
        statusEl.innerHTML = '<i class="fas fa-exclamation-triangle text-danger"></i> ' + EscaneoFacial.mensajeErrorCamara(e);
        return;
    }

    try {
        statusEl.innerHTML = '<i class="fas fa-spinner fa-spin me-2"></i> Conectando con el motor facial...';
        await EscaneoFacial.verificarMotor();
    } catch (e) {
        statusEl.innerHTML = '<i class="fas fa-exclamation-triangle text-danger"></i> ' + e.message;
        return;
    }

    isCameraActive = true;
    statusEl.style.display = 'none';
    document.getElementById('btn-capture').disabled = false;
}

function detenerCamara() {
    isCameraActive = false;
    if (controlEscaneo) controlEscaneo.cancelado = true;
    if (streamReference) {
        streamReference.getTracks().forEach(track => track.stop());
        streamReference = null;
    }
    const videoEl = document.getElementById('videoElement');
    if (videoEl) { videoEl.srcObject = null; videoEl.style.display = 'none'; }
    const overlay = document.getElementById('scan-guided-overlay');
    if (overlay) { overlay.classList.add('d-none'); overlay.classList.remove('d-flex'); }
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
  if (controlEscaneo && !controlEscaneo.cancelado) return; // ya hay un escaneo en curso

  const btn = document.getElementById("btn-capture");
  const overlay = document.getElementById("scan-guided-overlay");
  const progressText = document.getElementById("scan-progress-text");
  btn.disabled = true;
  // Overlay semitransparente: deja ver el rostro y muestra la instrucción
  overlay.classList.remove("d-none");
  overlay.classList.add("d-flex");
  overlay.style.background = 'rgba(0,0,0,0.25)';
  overlay.style.justifyContent = 'flex-end';

  const clienteId = currentClienteId; // fijo aunque se abra otro cliente durante el escaneo
  const control = controlEscaneo = { cancelado: false };
  try {
    const patrones = await EscaneoFacial.escaneoGuiado({
      videoEl: document.getElementById('videoElement'),
      canvasEl: document.getElementById('canvasElement'),
      control,
      onProgreso: (pct, texto) => { progressText.innerText = `${Math.round(pct)}% - ${texto}`; }
    });
    if (!patrones) return; // cancelado (modal cerrado)

    progressText.innerText = "100% · Guardando en servidor...";
    const res = await fetch("/api/clientes/" + clienteId + "/patrones", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ patrones })
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.success) {
      const msg = document.getElementById("scan-success-msg");
      msg.classList.remove("d-none");
      msg.innerHTML = `<i class='fas fa-check-circle me-2'></i> ¡Se agregaron ${patrones.length} patrones con éxito!`;
      setTimeout(() => msg.classList.add("d-none"), 3000);
      cargarClientes();
    } else {
      Swal.fire(res.status === 409 ? "Rostro ya registrado" : "Error", data.error || "No se guardaron los patrones", "error");
    }
  } catch (err) {
    console.error(err);
    Swal.fire("Error", err.message || "Problema de conexión.", "error");
  } finally {
    control.cancelado = true;
    btn.disabled = !isCameraActive;
    overlay.classList.remove("d-flex");
    overlay.classList.add("d-none");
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
