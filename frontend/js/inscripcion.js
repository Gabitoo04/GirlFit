// =============================================
// GIRL FIT - Módulo de Inscripción Rápida
// =============================================

let faceDescriptors = []; // Array para guardar descriptores faciales
let videoStreamSplit = null;
let huellaCapturada = false;

document.addEventListener('DOMContentLoaded', () => {
    cargarMembresiasCatalogo();

    // 1. Configurar búsqueda DNI
    const dniInput = document.getElementById('documento');
    if (dniInput) {
        dniInput.addEventListener('input', (e) => {
            const val = e.target.value.trim();
            const nombreInput = document.getElementById('nombre');
            if (val.length === 8 && /^\d+$/.test(val)) {
                buscarDni(val);
            } else if (nombreInput) {
                nombreInput.removeAttribute('readonly');
            }
        });
    }

    // 2. Configurar formulario
    const form = document.getElementById('formInscripcion');
    if (form) form.addEventListener('submit', procesarInscripcion);
});

// ====== CONSULTA DNI ======
async function buscarDni(dni) {
    const nombreInput = document.getElementById('nombre');
    if (!nombreInput) return;

    nombreInput.placeholder = 'Buscando datos en RENIEC...';
    try {
        const res = await fetch('/api/consultas/dni/' + dni);
        if (res.ok) {
            const data = await res.json();
            if (data.first_name) {
                // Formato Decolecta API
                nombreInput.value = data.first_name + ' ' + data.first_last_name + ' ' + data.second_last_name;
                nombreInput.classList.remove('is-invalid');
                // Bloquear para evitar agregar letras raras, pero se puede limpiar si el DNI cambia
                nombreInput.setAttribute('readonly', 'true');
            } else {
                Swal.fire('Atención', 'El DNI no devolvió resultados. Ingresa el nombre manualmente.', 'info');
                nombreInput.removeAttribute('readonly');
            }
        } else {
            nombreInput.removeAttribute('readonly');
            Swal.fire('Atención', 'No se pudo consultar el DNI. Ingresa el nombre manualmente.', 'info');
        }
    } catch (e) {
        console.error(e);
        nombreInput.removeAttribute('readonly');
        Swal.fire('Error de red', 'No se pudo conectar para validar el DNI. Ingresa el nombre manualmente.', 'error');
    } finally {
        nombreInput.placeholder = '';
    }
}

// ====== CARGAR PLANES DINÁMICAMENTE ======
async function cargarMembresiasCatalogo() {
    try {
        const res = await fetch('/api/catalogo');
        if (!res.ok) return;
        const planes = await res.json();
        
        const select = document.getElementById('membresia_tipo');
        if (!select) return;
        
        // Mantener la primera opción
        select.innerHTML = '<option value="">Selecciona un plan...</option>';
        
        planes.filter(p => p.estado === 'Activo').forEach(plan => {
            const opt = document.createElement('option');
            opt.value = plan.nombre; // Usamos el nombre como identificador que espera el backend
            opt.setAttribute('data-precio', parseFloat(plan.precio).toFixed(2));
            opt.textContent = `${plan.nombre} (S/. ${parseFloat(plan.precio).toFixed(2)})`;
            select.appendChild(opt);
        });
    } catch (e) {
        console.error('Error cargando catálogo de planes:', e);
    }
}

// ====== PRECIOS AUTOMÁTICOS ======
window.actualizarPrecioMembresia = function() {
    const select = document.getElementById('membresia_tipo');
    if (!select) return;
    const precio = select.options[select.selectedIndex]?.getAttribute('data-precio');
    const inputPrecio = document.getElementById('monto_pago');
    if (inputPrecio) {
        inputPrecio.value = precio ? precio : '';
    }
}

// ====== BIOMETRÍA FACIAL (motor del servidor, ver js/escaneoFacial.js) ======
let controlEscaneo = null;

window.abrirRegistroFacialSplit = async function() {
    document.getElementById('zona-formulario').className = 'col-md-7';
    document.getElementById('zona-biometria').classList.remove('d-none');

    const btnIniciar = document.getElementById('btn-iniciar-escaneo');
    const instruccionEl = document.getElementById('scan-instruction-text');
    const progresoEl = document.getElementById('scan-progress-text');
    btnIniciar.disabled = true;
    btnIniciar.innerText = 'Preparando cámara...';
    progresoEl.innerText = '0%';
    instruccionEl.innerText = 'Encendiendo cámara...';

    try {
        if (!videoStreamSplit) videoStreamSplit = await EscaneoFacial.abrirCamara(document.getElementById('videoElement'));
    } catch (e) {
        console.error('Error de cámara:', e);
        Swal.fire('Error de cámara', EscaneoFacial.mensajeErrorCamara(e), 'error');
        cerrarRegistroFacialSplit();
        return;
    }

    try {
        instruccionEl.innerText = 'Conectando con el motor facial...';
        await EscaneoFacial.verificarMotor();
    } catch (e) {
        console.error('Motor facial:', e);
        Swal.fire('Motor facial no disponible', e.message, 'error');
        cerrarRegistroFacialSplit();
        return;
    }

    btnIniciar.disabled = false;
    btnIniciar.innerText = faceDescriptors.length > 0 ? 'Repetir Escaneo' : 'Iniciar Escaneo';
    instruccionEl.innerText = 'Listo. Pulse "Iniciar Escaneo"';
}

window.cerrarRegistroFacialSplit = function() {
    if (controlEscaneo) controlEscaneo.cancelado = true;
    document.getElementById('zona-formulario').className = 'col-md-8 mx-auto';
    document.getElementById('zona-biometria').classList.add('d-none');
    if (videoStreamSplit) {
        videoStreamSplit.getTracks().forEach(t => t.stop());
        videoStreamSplit = null;
    }
    const videoEl = document.getElementById('videoElement');
    if (videoEl) videoEl.srcObject = null;
    const btnIniciar = document.getElementById('btn-iniciar-escaneo');
    if (btnIniciar) {
        btnIniciar.disabled = false;
        btnIniciar.innerText = faceDescriptors.length > 0 ? 'Repetir Escaneo' : 'Iniciar Escaneo';
    }
}

window.iniciarEscaneoGuiadoSplit = async function() {
    const videoEl = document.getElementById('videoElement');
    const canvasEl = document.getElementById('canvasElement');
    if (controlEscaneo && !controlEscaneo.cancelado) return; // ya hay un escaneo en curso
    if (!videoStreamSplit || !videoEl.videoWidth) {
        Swal.fire('Error', 'La cámara aún no está lista', 'error');
        return;
    }

    const instruccionEl = document.getElementById('scan-instruction-text');
    const progresoEl = document.getElementById('scan-progress-text');
    const btnIniciar = document.getElementById('btn-iniciar-escaneo');
    btnIniciar.disabled = true;
    btnIniciar.innerText = 'Escaneando rostro...';
    faceDescriptors = [];

    const control = controlEscaneo = { cancelado: false };
    try {
        const descriptores = await EscaneoFacial.escaneoGuiado({
            videoEl, canvasEl, control,
            onProgreso: (pct, texto) => { progresoEl.innerText = `${Math.round(pct)}%`; instruccionEl.innerText = texto; }
        });
        if (!descriptores) return; // cancelado al cerrar el panel
        faceDescriptors = descriptores;
        instruccionEl.innerText = '¡Rostro registrado!';
        btnIniciar.innerText = 'Completado';
        Swal.fire('Éxito', `Se capturaron ${descriptores.length} ángulos del rostro.`, 'success');
        setTimeout(cerrarRegistroFacialSplit, 1500);
    } catch (e) {
        console.error('Error en el escaneo:', e);
        faceDescriptors = [];
        Swal.fire('Error en el escaneo', e.message, 'error');
        btnIniciar.disabled = false;
        btnIniciar.innerText = 'Iniciar Escaneo';
    } finally {
        control.cancelado = true;
    }
}

// ==== WEBAUTHN HUELLA (SIMULACIÓN COHERENTE) ====
window.iniciarRegistroHuella = async function() {
    const res = await Swal.fire({
        title: 'Registrar Huella',
        text: '¿El cliente ha colocado el dedo en el sensor biométrico?',
        icon: 'info',
        showCancelButton: true,
        confirmButtonText: 'Sí, capturar huella',
        cancelButtonText: 'Cancelar'
    });
    
    if (res.isConfirmed) {
        Swal.fire({
            title: 'Leyendo huella...',
            allowOutsideClick: false,
            didOpen: () => { Swal.showLoading() }
        });
        
        setTimeout(() => {
            huellaCapturada = true;
            Swal.fire('Huella Capturada', 'Se asociará al guardar la inscripción.', 'success');
        }, 2000);
    } else {
        huellaCapturada = false;
        Swal.fire('Cancelado', 'No se capturó ninguna huella.', 'warning');
    }
}

// =============================================
// PROCESAMIENTO FINAL DE INSCRIPCIÓN
// =============================================
async function procesarInscripcion(e) {
    e.preventDefault();

    const datosRegistro = {
        documento: document.getElementById('documento').value.trim(),
        nombre: document.getElementById('nombre').value.trim(),
        telefono: document.getElementById('telefono').value.trim(),
        correo: document.getElementById('correo').value.trim(),
        direccion: document.getElementById('direccion').value.trim(),
        membresia_tipo: document.getElementById('membresia_tipo').value,
        monto_pago: document.getElementById('monto_pago').value,
        metodo_pago: document.getElementById('metodo_pago').value,
        patrones_faciales: faceDescriptors, // array de vectores
        huella_capturada: huellaCapturada // booleano
    };

    if (!datosRegistro.documento || !datosRegistro.nombre || !datosRegistro.membresia_tipo || !datosRegistro.metodo_pago) {
        Swal.fire('Datos incompletos', 'Llena DNI, Nombre, Tipo de Membresía y Método de Pago', 'warning');
        return;
    }

    if (faceDescriptors.length === 0 && !huellaCapturada) {
        Swal.fire({
            icon: 'error',
            title: 'Biometría Requerida',
            text: 'Debes registrar al menos el Rostro o la Huella del cliente para continuar.'
        });
        return;
    }

    if (datosRegistro.metodo_pago === 'EnLinea') {
        // Se cobra primero por la pasarela; la clienta se registra solo si el pago se aprueba
        const { metodo_pago, monto_pago, ...cuerpo } = datosRegistro;
        const r = await PagoOnline.pagar({
            url: '/api/inscripcion/online', cuerpo,
            monto: monto_pago, concepto: `Inscripción ${datosRegistro.membresia_tipo} · ${datosRegistro.nombre}`
        });
        if (!r) return;
        if (r.ok) {
            Swal.fire({ icon: 'success', title: '¡Inscripción Exitosa!', html: `Pago en línea aprobado.<br><small class="text-muted">Ref. ${escaparHTML(r.datos.referencia || '')}</small>` })
                .then(() => { window.location.href = 'clientes'; });
        } else if (!r.mostrado) {
            Swal.fire('Error', r.datos.error || 'No se pudo completar la inscripción', 'error');
        }
        return;
    }

    Swal.fire({
        title: 'Procesando...',
        text: 'Inscribiendo cliente y generando pagos...',
        allowOutsideClick: false,
        didOpen: () => { Swal.showLoading() }
    });

    try {
        const res = await fetch('/api/inscripcion', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(datosRegistro)
        });
        const result = await res.json();
        
        if (result.success) {
            Swal.fire({
                icon: 'success',
                title: '¡Inscripción Exitosa!',
                text: 'Cliente, membresía y pagos generados con éxito.'
            }).then(() => {
                window.location.href = 'clientes'; // Redirige limpio gracias a las clean URLs
            });
        } else {
            Swal.fire('Error', result.error || 'No se pudo completar la inscripción', 'error');
        }
    } catch (error) {
        console.error(error);
        Swal.fire('Error', 'Fallo de conexión con el servidor', 'error');
    }
}

