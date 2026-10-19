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
// Listado paginado: la búsqueda se hace en el servidor sobre todas las clientas
let listadoClientes = null;
async function cargarClientes() {
    if (!listadoClientes) listadoClientes = crearListadoPaginado({ url: '/api/clientes', buscadorId: 'buscador-clientes', contenedorId: 'paginacion-clientes', pintar: pintarClientes });
    try {
        await listadoClientes.recargar();
    } catch (error) {
        console.error(error);
        const tbody = document.getElementById('tabla-clientes');
        if (tbody) tbody.innerHTML = '<tr><td colspan="9" class="text-center text-danger">Error cargando los datos</td></tr>';
    }
}

function pintarClientes(data) {
    try {
        const tbody = document.getElementById('tabla-clientes');
        if (!tbody) return;

        if (data.length === 0) {
            window._clientesData = [];
            tbody.innerHTML = '<tr><td colspan="9" class="text-center">No se encontraron clientas</td></tr>';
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

            const edad = edadDesde(c.fecha_nacimiento);
            const badgeConsentimiento = c.consentimiento_biometrico
                ? `<span class="badge bg-success" title="Autorización vigente">Vigente${edad !== null && edad < MAYORIA_EDAD ? ' · menor' : ''}</span>`
                : (c.patrones_count || c.huella_count)
                    ? `<span class="badge bg-danger" title="Tiene biometría pero no autorización: el escáner no la reconoce">Falta</span>`
                    : `<span class="badge bg-light text-muted border">No</span>`;


            return `
            <tr class="align-middle">
                <td>${c.id}</td>
                <td class="fw-bold">${escaparHTML(c.documento || '-')}</td>
                <td>${escaparHTML(c.nombre)}${c.rutina_actual ? `<div class="small text-muted"><i class="fas fa-dumbbell me-1"></i>${escaparHTML(c.rutina_actual)}</div>` : ''}</td>
                <td>${escaparHTML(c.telefono || '-')}</td>
                <td>${escaparHTML(c.correo || '-')}${c.correo ? (c.correo_verificado
                    ? ' <i class="fas fa-check-circle text-success" title="Correo verificado"></i>'
                    : ` <button class="btn btn-link btn-sm p-0 ms-1" data-on-click="verificarCorreoCliente" data-args="${accionArgs(c.id)}" title="Enviar código para verificar el correo">Verificar</button>`) : ''}</td>
                <td class="text-center">${badgeFacial}</td>
                  <td class="text-center">${badgeHuella}</td>
                <td class="text-center">${badgeConsentimiento}</td>
                <td style="white-space: nowrap;">
                    ${edad !== null && edad < MAYORIA_EDAD && !c.apoderado_correo ? `<button class="btn btn-sm btn-warning me-1" data-on-click="gestionarApoderado" data-args="${accionArgs(c.id)}" title="Falta el correo del apoderado"><i class="fas fa-child"></i></button>` : ''}
                    <button class="btn btn-sm btn-outline-primary me-1" data-on-click="editarCliente" data-args="${accionArgs(c.id)}" title="Editar datos"><i class="fas fa-edit"></i></button>
                    <button class="btn btn-sm btn-outline-secondary me-1" data-on-click="abrirRegistroFacial" data-args="${accionArgs(c.id, c.nombre)}" title="Registrar rostro"><i class="fas fa-camera"></i></button>
                    <div class="dropdown d-inline-block">
                        <button class="btn btn-sm btn-outline-dark" type="button" data-bs-toggle="dropdown" aria-expanded="false" title="Más opciones" data-bs-popper-config='{"strategy":"fixed"}'><i class="fas fa-ellipsis-v px-1"></i></button>
                        <ul class="dropdown-menu dropdown-menu-end shadow-sm">
                            ${edad !== null && edad < MAYORIA_EDAD ? `<li><button class="dropdown-item" data-on-click="gestionarApoderado" data-args="${accionArgs(c.id)}"><i class="fas fa-child fa-fw me-2 text-info"></i>Apoderado${c.aviso_ingreso_apoderado ? ' <small class="text-muted">(aviso con foto)</small>' : ''}</button></li>` : ''}
                            <li><button class="dropdown-item" data-on-click="gestionarConsentimiento" data-args="${accionArgs(c.id)}"><i class="fas fa-user-shield fa-fw me-2"></i>Autorización biométrica</button></li>
                            <li><button class="dropdown-item" data-on-click="agregarHuellaCliente" data-args="${accionArgs(c.id, c.nombre)}"><i class="fas fa-fingerprint fa-fw me-2 text-success"></i>Registrar huella</button></li>
                            <li><button class="dropdown-item" data-on-click="limpiarPatronesRapido" data-args="${accionArgs(c.id)}"><i class="fas fa-sync-alt fa-fw me-2 text-warning"></i>Restablecer biometría</button></li>
                            <li><hr class="dropdown-divider"></li>
                            <li><button class="dropdown-item text-danger" data-on-click="eliminarCliente" data-args="${accionArgs(c.id)}"><i class="fas fa-trash fa-fw me-2"></i>Eliminar clienta</button></li>
                        </ul>
                    </div>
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
        if (tbody) tbody.innerHTML = '<tr><td colspan="9" class="text-center text-danger">Error cargando los datos</td></tr>';
    }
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
    // Nombres y apellidos (los antiguos, guardados en un solo campo, se separan solos)
    const partes = cliente.nombres ? { nombres: cliente.nombres, apellidos: cliente.apellidos || '' } : dividirNombre(cliente.nombre);
    ponerNombre('nombre', partes.nombres, partes.apellidos);
    // Nombre validado con RENIEC: no se edita (solo cambiando el DNI); el servidor también lo impide
    const campos = [document.getElementById('nombres'), document.getElementById('apellidos')];
    const marca = document.getElementById('nombre_reniec');
    const bloquear = () => {
        const mismoDni = document.getElementById('documento').value.trim() === (cliente.documento || '');
        const fijo = !!cliente.nombre_verificado && mismoDni;
        campos.forEach(el => { el.readOnly = fijo; });
        if (fijo) ponerNombre('nombre', partes.nombres, partes.apellidos);
        marca.innerHTML = fijo ? '<i class="fas fa-lock me-1"></i>Validado con RENIEC: solo cambia si cambias el DNI' : '';
    };
    document.getElementById('documento').oninput = bloquear;
    bloquear();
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
        nombres: document.getElementById('nombres').value.trim(),
        apellidos: document.getElementById('apellidos').value.trim(),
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
    if (!tieneConsentimiento(id)) return;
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
    const guiaEl = document.getElementById('scan-guia');
    if (guiaEl) EscaneoFacial.crearGuia(guiaEl); // vuelve al estado inicial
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
  // Guía debajo del video: la bolita sigue la cabeza y el aro marca a dónde llevarla
  const guia = EscaneoFacial.crearGuia(document.getElementById("scan-guia"));
  btn.disabled = true;

  const clienteId = currentClienteId; // fijo aunque se abra otro cliente durante el escaneo
  const control = controlEscaneo = { cancelado: false };
  try {
    const patrones = await EscaneoFacial.escaneoGuiado({
      videoEl: document.getElementById('videoElement'),
      canvasEl: document.getElementById('canvasElement'),
      control, guia
    });
    if (!patrones) return; // cancelado (modal cerrado)

    guia.texto("Guardando en el servidor...", 100);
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
    if (!tieneConsentimiento(id)) return;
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


// =============================================
// Consentimiento para datos biométricos (Ley 29733)
// =============================================
const MAYORIA_EDAD = 18;

// Edad en años cumplidos; fecha 'AAAA-MM-DD' (sin new Date(texto), que se desfasa por zona horaria)
function edadDesde(fecha) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '')) return null;
    const [a, m, d] = fecha.split('-').map(Number);
    const h = new Date();
    return h.getFullYear() - a - ((h.getMonth() + 1 < m || (h.getMonth() + 1 === m && h.getDate() < d)) ? 1 : 0);
}

function tieneConsentimiento(id) {
    const c = (window._clientesData || []).find(x => x.id === id);
    if (c && c.consentimiento_biometrico) return true;
    Swal.fire({
        icon: 'warning', title: 'Falta la autorización',
        text: 'Antes de registrar rostro o huella, registra la autorización de datos biométricos de la clienta.',
        showCancelButton: true, confirmButtonText: 'Registrar autorización', cancelButtonText: 'Cancelar'
    }).then(r => { if (r.isConfirmed) gestionarConsentimiento(id); });
    return false;
}

// Apoderado de un menor: datos, correo para "Mi cuenta" y aviso con foto en cada ingreso
window.gestionarApoderado = async function(id) {
    const c = (window._clientesData || []).find(x => x.id === id);
    if (!c) return;
    const v = (x) => escaparHTML(x || '');
    const r = await Swal.fire({
        title: 'Apoderado de ' + escaparHTML(c.nombre.split(' ')[0]),
        html: `<div class="text-start small">
            <div class="row g-2 mb-2">
              <div class="col-6"><label class="form-label fw-bold mb-1" for="ap_nombres">Nombres del padre, madre o tutor</label><input id="ap_nombres" class="form-control form-control-sm" maxlength="75" value="${v(dividirNombre(c.apoderado_nombre).nombres)}"></div>
              <div class="col-6"><label class="form-label fw-bold mb-1" for="ap_apellidos">Apellidos</label><input id="ap_apellidos" class="form-control form-control-sm" maxlength="75" value="${v(dividirNombre(c.apoderado_nombre).apellidos)}"></div>
            </div>
            <div class="row g-2 mb-2">
              <div class="col-6"><label class="form-label fw-bold mb-1" for="ap_doc">DNI / CE</label><input id="ap_doc" class="form-control form-control-sm" maxlength="12" data-solo="documento" value="${v(c.apoderado_documento)}"></div>
              <div class="col-6"><label class="form-label fw-bold mb-1" for="ap_par">Parentesco</label><select id="ap_par" class="form-select form-select-sm">${['Madre', 'Padre', 'Tutor legal'].map(p => `<option${c.apoderado_parentesco === p ? ' selected' : ''}>${p}</option>`).join('')}</select></div>
            </div>
            <div class="row g-2 mb-2">
              <div class="col-7"><label class="form-label fw-bold mb-1" for="ap_correo">Correo</label><input id="ap_correo" type="email" class="form-control form-control-sm" maxlength="150" value="${v(c.apoderado_correo)}"></div>
              <div class="col-5"><label class="form-label fw-bold mb-1" for="ap_tel">Celular</label><input id="ap_tel" class="form-control form-control-sm" maxlength="15" data-solo="telefono" value="${v(c.apoderado_telefono)}"></div>
            </div>
            <div class="form-check"><input class="form-check-input" type="checkbox" id="ap_aviso"${c.aviso_ingreso_apoderado ? ' checked' : ''}>
              <label class="form-check-label" for="ap_aviso">El apoderado <b>autoriza</b> recibir un correo en cada ingreso, con la hora y una foto de la cámara de ingreso (recortada al rostro; no se guarda).</label></div>
            <p class="text-muted mt-2 mb-0">Con su DNI y este correo, el apoderado entra a <b>Mi cuenta</b> en la página web y ve la membresía, rutina, asistencias y pagos del menor.</p>
          </div>`,
        showCancelButton: true, confirmButtonText: 'Guardar', cancelButtonText: 'Cancelar', focusConfirm: false,
        preConfirm: async () => {
            const cuerpo = {
                apoderado_nombre: [document.getElementById('ap_nombres').value.trim(), document.getElementById('ap_apellidos').value.trim()].filter(Boolean).join(' '),
                apoderado_documento: document.getElementById('ap_doc').value.trim(),
                apoderado_parentesco: document.getElementById('ap_par').value,
                apoderado_correo: document.getElementById('ap_correo').value.trim(),
                apoderado_telefono: document.getElementById('ap_tel').value.trim(),
                aviso_ingreso_apoderado: document.getElementById('ap_aviso').checked
            };
            const res = await fetch(`/api/clientes/${id}/apoderado`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
            const d = await res.json().catch(() => ({}));
            if (!res.ok) { Swal.showValidationMessage(d.error || 'No se pudo guardar'); return false; }
            return true;
        }
    });
    if (r.isConfirmed) { showToast('Datos del apoderado guardados', 'success'); cargarClientes(); }
};

window.gestionarConsentimiento = async function(id) {
    const c = (window._clientesData || []).find(x => x.id === id);
    if (!c) return;
    let historial = [], texto = null;
    try {
        const [rh, rt] = await Promise.all([fetch(`/api/clientes/${id}/consentimiento`), fetch('/api/clientes/consentimiento/texto')]);
        historial = await rh.json(); texto = await rt.json();
        if (!rh.ok || !rt.ok) throw new Error(historial.error || texto.error || 'No se pudo cargar');
    } catch (e) {
        return Swal.fire('Error', e.message, 'error');
    }
    const filasHistorial = historial.length
        ? historial.map(h => `<tr><td class="text-nowrap">${new Date(h.creado_en).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })}</td>
            <td><span class="badge ${h.accion === 'Otorgado' ? 'bg-success' : 'bg-danger'}">${escaparHTML(h.accion)}</span></td>
            <td class="small">${h.es_menor ? `Menor (${h.edad}) · ${escaparHTML(h.apoderado_parentesco || '')}: ${escaparHTML(h.apoderado_nombre || '')} (${escaparHTML(h.apoderado_documento || '')})` : escaparHTML(h.motivo || (h.edad ? h.edad + ' años' : ''))}</td>
            <td class="small">${escaparHTML(h.usuario || '-')}</td></tr>`).join('')
        : '<tr><td colspan="4" class="text-muted text-center">Sin registros</td></tr>';
    const tablaHistorial = `<div class="text-start mt-3"><h6 class="fw-bold">Historial</h6>
        <div class="table-responsive" style="max-height:180px"><table class="table table-sm mb-0"><tbody>${filasHistorial}</tbody></table></div></div>`;

    if (c.consentimiento_biometrico) {
        const r = await Swal.fire({
            title: 'Autorización vigente',
            html: `<p class="mb-1"><b>${escaparHTML(c.nombre)}</b> autorizó el uso de sus datos biométricos.</p>
                   <p class="small text-muted">Revocar borra de inmediato sus patrones faciales y huellas; podrá seguir asistiendo con registro manual.</p>${tablaHistorial}`,
            width: 650, showCancelButton: true, showConfirmButton: true,
            confirmButtonText: 'Revocar y borrar biometría', confirmButtonColor: '#d33', cancelButtonText: 'Cerrar'
        });
        if (!r.isConfirmed) return;
        const m = await Swal.fire({
            title: 'Revocar autorización', input: 'text', inputLabel: 'Motivo',
            inputPlaceholder: 'Ej.: la clienta lo solicitó', showCancelButton: true, confirmButtonText: 'Revocar', confirmButtonColor: '#d33',
            inputValidator: (v) => (!v || v.trim().length < 3) ? 'Indica el motivo' : undefined
        });
        if (!m.isConfirmed) return;
        const res = await fetch(`/api/clientes/${id}/consentimiento/revocar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ motivo: m.value.trim() }) });
        const d = await res.json();
        if (!res.ok) return Swal.fire('Error', d.error || 'No se pudo revocar', 'error');
        Swal.fire('Autorización revocada', `Se borraron ${d.patrones} patrón(es) facial(es) y ${d.huellas} huella(s).`, 'success');
        return cargarClientes();
    }

    const r = await Swal.fire({
        title: 'Autorización de datos biométricos',
        width: 700,
        html: `<div class="text-start">
            <p class="mb-2"><b>${escaparHTML(c.nombre)}</b> (DNI ${escaparHTML(c.documento || 'S/D')})</p>
            <div class="small border rounded p-2 bg-light mb-2" style="max-height:150px;overflow:auto">${texto.texto.map(p => `<p class="mb-1">${escaparHTML(p)}</p>`).join('')}</div>
            <label class="form-label small mb-1">Fecha de nacimiento</label>
            <input type="date" id="cs_nacimiento" class="form-control form-control-sm mb-1" value="${escaparHTML(c.fecha_nacimiento || '')}">
            <small id="cs_edad" class="text-muted d-block mb-2"></small>
            <div id="cs_apoderado" class="d-none border rounded p-2 mb-2">
              <div class="alert alert-warning py-1 small mb-2">${escaparHTML(texto.texto_menor)}</div>
              <div class="row g-1 mb-1"><div class="col-6"><input id="cs_ap_nombres" class="form-control form-control-sm" placeholder="Nombres del padre, madre o tutor" maxlength="75"></div>
                <div class="col-6"><input id="cs_ap_apellidos" class="form-control form-control-sm" placeholder="Apellidos" maxlength="75"></div></div>
              <div class="row g-1"><div class="col-6"><input id="cs_ap_doc" class="form-control form-control-sm" placeholder="DNI / CE del apoderado" maxlength="12" data-solo="documento"></div>
              <div class="col-6"><select id="cs_ap_par" class="form-select form-select-sm"><option value="">Parentesco...</option>${texto.parentescos.map(p => `<option>${escaparHTML(p)}</option>`).join('')}</select></div></div>
            </div>
            <div class="form-check"><input class="form-check-input" type="checkbox" id="cs_acepta"><label class="form-check-label" for="cs_acepta">La clienta (o su apoderado) <b>autoriza</b> el tratamiento descrito.</label></div>
          </div>${tablaHistorial}`,
        showCancelButton: true, confirmButtonText: 'Registrar autorización', cancelButtonText: 'Cancelar',
        didOpen: () => {
            const actualizar = () => {
                const edad = edadDesde(document.getElementById('cs_nacimiento').value);
                document.getElementById('cs_edad').innerText = edad === null ? '' : `${edad} años${edad < texto.mayoria_edad ? ' · menor de edad: autoriza su padre, madre o tutor' : ''}`;
                document.getElementById('cs_apoderado').classList.toggle('d-none', !(edad !== null && edad >= 0 && edad < texto.mayoria_edad));
            };
            document.getElementById('cs_nacimiento').addEventListener('change', actualizar);
            actualizar();
        },
        preConfirm: async () => {
            const cuerpo = {
                acepta: document.getElementById('cs_acepta').checked,
                fecha_nacimiento: document.getElementById('cs_nacimiento').value,
                apoderado_nombre: [document.getElementById('cs_ap_nombres').value.trim(), document.getElementById('cs_ap_apellidos').value.trim()].filter(Boolean).join(' '),
                apoderado_documento: document.getElementById('cs_ap_doc').value.trim(),
                apoderado_parentesco: document.getElementById('cs_ap_par').value
            };
            const res = await fetch(`/api/clientes/${id}/consentimiento`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
            const d = await res.json().catch(() => ({}));
            if (!res.ok) { Swal.showValidationMessage(escaparHTML(d.error || 'No se pudo registrar')); return false; }
            return d;
        }
    });
    if (!r.isConfirmed) return;
    Swal.fire('Autorización registrada', r.value.es_menor ? `Menor de edad (${r.value.edad} años): quedó registrado su apoderado.` : 'Ya puedes registrar su rostro o huella.', 'success');
    cargarClientes();
};


// Verificación del correo desde recepción: se envía un código y la clienta lo dicta
window.verificarCorreoCliente = async function(id) {
  const c = (window._clientesData || []).find(x => x.id === id);
  if (!c) return;
  const envio = await fetch(`/api/clientes/${id}/correo/codigo`, { method: 'POST' });
  const d = await envio.json().catch(() => ({}));
  if (!envio.ok && !/hace un momento/.test(d.error || '')) return Swal.fire('No se pudo enviar', d.error || 'Error enviando el código', 'error');
  const r = await Swal.fire({
    title: 'Verificar correo',
    html: `Enviamos un código de 6 dígitos a <b>${escaparHTML(c.correo)}</b>.<br><small class="text-muted">Pídele a la clienta que lo revise y te lo dicte.</small>`,
    input: 'text', inputAttributes: { inputmode: 'numeric', maxlength: 6, 'data-solo': 'digitos' }, inputPlaceholder: '000000',
    showCancelButton: true, confirmButtonText: 'Verificar', cancelButtonText: 'Cancelar', showLoaderOnConfirm: true,
    preConfirm: async (codigo) => {
      const res = await fetch(`/api/clientes/${id}/correo/verificar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codigo: String(codigo || '').trim() }) });
      const v = await res.json().catch(() => ({}));
      if (!res.ok) { Swal.showValidationMessage(escaparHTML(v.error || 'Código incorrecto')); return false; }
      return true;
    }
  });
  if (!r.isConfirmed) return;
  if (typeof showToast === 'function') showToast('Correo verificado', 'success');
  cargarClientes();
};
