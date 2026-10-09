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

// ====== BIOMETRÍA FACIAL ======
let modelosPromise = null;
let escaneoActivo = false;

// Carga única de los modelos de IA (se reintenta si falla)
function cargarModelosIA() {
    if (!modelosPromise) {
        modelosPromise = Promise.all([
            faceapi.nets.tinyFaceDetector.loadFromUri('/models'),
            faceapi.nets.faceLandmark68Net.loadFromUri('/models'),
            faceapi.nets.faceRecognitionNet.loadFromUri('/models')
        ]).catch(e => {
            modelosPromise = null;
            throw e;
        });
    }
    return modelosPromise;
}

// Precargar en segundo plano al entrar a la página
document.addEventListener('DOMContentLoaded', () => {
    if (typeof faceapi !== 'undefined') cargarModelosIA().catch(e => console.error('Error precargando modelos IA:', e));
});

const esperar = (ms) => new Promise(r => setTimeout(r, ms));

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

    // 1. Cámara (errores separados de la IA para saber qué falló)
    try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            throw Object.assign(new Error('Este navegador o dirección no permite usar la cámara (se requiere localhost o https).'), { name: 'SinSoporte' });
        }
        const videoEl = document.getElementById('videoElement');
        if (!videoStreamSplit) {
            videoStreamSplit = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
            videoEl.srcObject = videoStreamSplit;
        }
        // Esperar a que el video tenga dimensiones reales (si no, videoWidth = 0)
        if (!videoEl.videoWidth) {
            await Promise.race([
                new Promise(resolve => videoEl.addEventListener('loadedmetadata', resolve, { once: true })),
                esperar(8000).then(() => { throw Object.assign(new Error('La cámara no envía imagen.'), { name: 'SinImagen' }); })
            ]);
        }
    } catch (e) {
        console.error('Error de cámara:', e);
        const mensajes = {
            NotAllowedError: 'El navegador bloqueó la cámara. Haz clic en el candado de la barra de direcciones y permite la cámara.',
            NotFoundError: 'No se encontró ninguna cámara. Si usas DroidCam, abre DroidCam Client y conecta el celular antes de abrir esta página.',
            NotReadableError: 'La cámara está ocupada por otra aplicación o pestaña (Zoom, Meet, otra pestaña del sistema, la app de DroidCam con vista previa). Ciérrala e inténtalo de nuevo.',
            SinImagen: 'La cámara no envía imagen. Si usas DroidCam, verifica que el celular esté conectado y mostrando video en DroidCam Client.'
        };
        Swal.fire('Error de cámara', mensajes[e.name] || `${e.name}: ${e.message}`, 'error');
        cerrarRegistroFacialSplit();
        return;
    }

    // 2. Modelos de IA
    try {
        if (typeof faceapi === 'undefined') throw new Error('No se cargó face-api.min.js');
        instruccionEl.innerText = 'Cargando IA...';
        await cargarModelosIA();
    } catch (e) {
        console.error('Error cargando IA:', e);
        Swal.fire('Error al cargar la IA', 'No se pudieron cargar los modelos de reconocimiento facial desde /models. Detalle: ' + e.message, 'error');
        cerrarRegistroFacialSplit();
        return;
    }

    btnIniciar.disabled = false;
    btnIniciar.innerText = 'Iniciar Escaneo';
    instruccionEl.innerText = 'Listo. Pulse "Iniciar Escaneo"';
}

window.cerrarRegistroFacialSplit = function() {
    escaneoActivo = false;
    document.getElementById('zona-formulario').className = 'col-md-8 mx-auto';
    document.getElementById('zona-biometria').classList.add('d-none');
    if (videoStreamSplit) {
        videoStreamSplit.getTracks().forEach(t => t.stop());
        videoStreamSplit = null;
    }
    const videoEl = document.getElementById('videoElement');
    if (videoEl) videoEl.srcObject = null;
    const canvasEl = document.getElementById('canvasElement');
    if (canvasEl) canvasEl.getContext('2d').clearRect(0, 0, canvasEl.width, canvasEl.height);
    const btnIniciar = document.getElementById('btn-iniciar-escaneo');
    if (btnIniciar) {
        btnIniciar.disabled = false;
        btnIniciar.innerText = faceDescriptors.length > 0 ? 'Repetir Escaneo' : 'Iniciar Escaneo';
    }
}

function detectarPose(landmarks) {
    const pts = landmarks.positions;
    const nariz = pts[30];
    const orejaIzq = pts[0];
    const orejaDer = pts[16];
    const barbilla = pts[8];
    const ojoCentroY = (pts[36].y + pts[45].y) / 2;

    const yawRatio = (nariz.x - orejaIzq.x) / ((orejaDer.x - nariz.x) || 1);
    const pitchRatio = (nariz.y - ojoCentroY) / ((barbilla.y - nariz.y) || 1);

    if (yawRatio > 1.6) return 'IZQUIERDA';
    if (yawRatio < 0.6) return 'DERECHA';
    if (pitchRatio < 0.55) return 'ARRIBA';
    if (pitchRatio > 1.1) return 'ABAJO';
    return 'FRENTE';
}

window.iniciarEscaneoGuiadoSplit = async function() {
    const videoEl = document.getElementById('videoElement');
    const canvasEl = document.getElementById('canvasElement');
    if (escaneoActivo) return;
    if (!videoEl || !canvasEl || typeof faceapi === 'undefined' || !videoStreamSplit || !videoEl.videoWidth) {
        Swal.fire('Error', 'La cámara o la IA aún no están listas', 'error');
        return;
    }

    const instruccionEl = document.getElementById('scan-instruction-text');
    const progresoEl = document.getElementById('scan-progress-text');
    const btnIniciar = document.getElementById('btn-iniciar-escaneo');

    btnIniciar.disabled = true;
    btnIniciar.innerText = 'Escaneando rostro...';
    faceDescriptors = []; // Limpiar capturas previas
    progresoEl.innerText = '0%';

    const dims = { width: videoEl.videoWidth, height: videoEl.videoHeight };
    faceapi.matchDimensions(canvasEl, dims);
    const ctx = canvasEl.getContext('2d');
    const opciones = new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.4 });

    // Secuencia de poses. Si la pose no se reconoce en TIEMPO_MAX_PASO
    // (gorra, lentes, mala luz), se guarda igual el rostro detectado para no quedar atascado.
    const pasos = [
        { id: 'FRENTE', texto: 'Mire fijamente al frente' },
        { id: 'IZQUIERDA', texto: 'Gire la cabeza a la izquierda' },
        { id: 'DERECHA', texto: 'Gire la cabeza a la derecha' },
        { id: 'ARRIBA', texto: 'Levante un poco la cabeza' },
        { id: 'ABAJO', texto: 'Baje un poco la cabeza' }
    ];
    const TIEMPO_MAX_PASO = 5000;
    let pasoActual = 0;
    let framesValidos = 0;
    let inicioPaso = Date.now();

    escaneoActivo = true;
    instruccionEl.innerText = pasos[0].texto;

    while (escaneoActivo && pasoActual < pasos.length) {
        let detection;
        try {
            detection = await faceapi.detectSingleFace(videoEl, opciones).withFaceLandmarks().withFaceDescriptor();
        } catch (e) {
            console.error('Error detectando rostro:', e);
            instruccionEl.innerText = 'Error de la IA. Cierre y vuelva a abrir la cámara.';
            break;
        }
        if (!escaneoActivo) break; // Se cerró el panel mientras detectaba

        ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);

        if (detection) {
            const box = detection.detection.box;
            ctx.strokeStyle = 'rgba(241, 146, 185, 0.9)'; // Color rosa GF
            ctx.lineWidth = 4;
            ctx.strokeRect(box.x, box.y, box.width, box.height);

            const paso = pasos[pasoActual];
            const poseOk = detectarPose(detection.landmarks) === paso.id;
            const tiempoAgotado = Date.now() - inicioPaso > TIEMPO_MAX_PASO;

            framesValidos = poseOk ? framesValidos + 1 : 0;

            if (framesValidos >= 2 || tiempoAgotado) {
                faceDescriptors.push(Array.from(detection.descriptor));
                pasoActual++;
                framesValidos = 0;
                inicioPaso = Date.now();
                progresoEl.innerText = `${Math.round((pasoActual / pasos.length) * 100)}%`;
                if (pasoActual < pasos.length) instruccionEl.innerText = pasos[pasoActual].texto;
            } else {
                instruccionEl.innerText = poseOk ? `¡Bien! Mantén la pose...` : paso.texto;
            }
        } else {
            framesValidos = 0;
            instruccionEl.innerText = 'No se detecta rostro. Acércate a la cámara.';
        }

        await esperar(120);
    }

    const completado = escaneoActivo && pasoActual >= pasos.length;
    escaneoActivo = false;

    if (completado) {
        instruccionEl.innerText = '¡Rostro registrado!';
        btnIniciar.innerText = 'Completado';
        Swal.fire('Éxito', `Se capturaron ${faceDescriptors.length} ángulos del rostro.`, 'success');
        setTimeout(cerrarRegistroFacialSplit, 1500);
    } else {
        // Escaneo interrumpido: no dejar capturas a medias
        faceDescriptors = [];
        btnIniciar.disabled = false;
        btnIniciar.innerText = 'Iniciar Escaneo';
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

