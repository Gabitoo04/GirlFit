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
            if (val.length === 8 && /^\d+$/.test(val)) {
                buscarDni(val);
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
            } else {
                Swal.fire('Atención', 'El DNI no devolvió resultados. Ingresa el nombre manualmente.', 'info');
            }
        } else {
            Swal.fire('Error', 'Servicio de consulta DNI no disponible.', 'error');
        }
    } catch (e) {
        console.error(e);
        Swal.fire('Error de red', 'No se pudo conectar para validar el DNI', 'error');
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

// ====== BIOMETRÍA FACIAL ======
window.abrirRegistroFacialSplit = async function() {
    document.getElementById('zona-formulario').className = 'col-md-7';
    document.getElementById('zona-biometria').classList.remove('d-none');
    
    try {
        const videoEl = document.getElementById('videoElement');
        videoStreamSplit = await navigator.mediaDevices.getUserMedia({ video: true });
        videoEl.srcObject = videoStreamSplit;
        
        // Cargar modelos de IA si aún no están cargados
        if (typeof faceapi !== 'undefined' && !faceapi.nets.tinyFaceDetector.params) {
            await Promise.all([
                faceapi.nets.tinyFaceDetector.loadFromUri('/models'),
                faceapi.nets.faceLandmark68Net.loadFromUri('/models'),
                faceapi.nets.faceRecognitionNet.loadFromUri('/models')
            ]);
        }
    } catch (e) {
        console.error(e);
        Swal.fire('Error', 'No se pudo encender la cámara. Revisa los permisos del navegador.', 'error');
        cerrarRegistroFacialSplit();
    }
}

window.cerrarRegistroFacialSplit = function() {
    document.getElementById('zona-formulario').className = 'col-md-8 mx-auto';
    document.getElementById('zona-biometria').classList.add('d-none');
    if (videoStreamSplit) {
        videoStreamSplit.getTracks().forEach(t => t.stop());
        videoStreamSplit = null;
    }
}

window.iniciarEscaneoGuiadoSplit = async function() {
    const videoEl = document.getElementById('videoElement');
    const canvasEl = document.getElementById('canvasElement');
    if (!videoEl || !canvasEl || typeof faceapi === 'undefined') {
        Swal.fire('Error', 'Librerías de IA no listas', 'error');
        return;
    }
    
    faceapi.matchDimensions(canvasEl, { width: videoEl.videoWidth, height: videoEl.videoHeight });
    let step = 1;
    let progress = 0;
    
    document.getElementById('btn-iniciar-escaneo').disabled = true;
    document.getElementById('btn-iniciar-escaneo').innerText = 'Escaneando rostros...';
    faceDescriptors = []; // Limpiar capturas previas
    
    const scanInterval = setInterval(async () => {
        const detection = await faceapi.detectSingleFace(videoEl, new faceapi.TinyFaceDetectorOptions()).withFaceLandmarks().withFaceDescriptor();
        
        const ctx = canvasEl.getContext('2d');
        ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
        
        if (detection) {
            faceDescriptors.push(Array.from(detection.descriptor)); // Guardar array normalizado
            progress += 0.05;
            
            if (progress >= 0.25 && step === 1) { step = 2; progress = 0.25; }
            else if (progress >= 0.50 && step === 2) { step = 3; progress = 0.50; }
            else if (progress >= 0.75 && step === 3) { step = 4; progress = 0.75; }
            
            document.getElementById('scan-progress-text').innerText = Math.round(progress * 100) + '%';
            
            if (step === 1) document.getElementById('scan-instruction-text').innerText = "Mire al frente";
            if (step === 2) document.getElementById('scan-instruction-text').innerText = "Mire un poco a la izquierda";
            if (step === 3) document.getElementById('scan-instruction-text').innerText = "Mire un poco a la derecha";
            if (step === 4) document.getElementById('scan-instruction-text').innerText = "Sonría un poco";
            
            faceapi.draw.drawDetections(canvasEl, faceapi.resizeResults(detection, { width: videoEl.videoWidth, height: videoEl.videoHeight }));
            
            if (progress >= 1) {
                clearInterval(scanInterval);
                document.getElementById('scan-progress-text').innerText = '100%';
                document.getElementById('scan-instruction-text').innerText = '¡Rostro capturado!';
                document.getElementById('btn-iniciar-escaneo').innerText = 'Completado';
                Swal.fire('Éxito', 'Rostro capturado. Continúa llenando el formulario.', 'success');
                cerrarRegistroFacialSplit();
            }
        }
    }, 200);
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
        patrones_faciales: faceDescriptors, // array de vectores
        huella_capturada: huellaCapturada // booleano
    };

    if (!datosRegistro.documento || !datosRegistro.nombre || !datosRegistro.membresia_tipo) {
        Swal.fire('Datos incompletos', 'Llena DNI, Nombre y Tipo de Membresía', 'warning');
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
