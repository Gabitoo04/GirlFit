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

    // 2. Tipo de inscripción (adulto / menor), consentimiento biométrico y menores de edad
    document.querySelectorAll('input[name="tipo_inscripcion"]').forEach(r => r.addEventListener('change', aplicarTipoInscripcion));
    aplicarTipoInscripcion();
    ['fecha_nacimiento', 'consentimiento_biometrico'].forEach(id =>
        document.getElementById(id).addEventListener('change', actualizarConsentimiento));
    document.getElementById('ver-texto-consentimiento').addEventListener('click', (e) => { e.preventDefault(); mostrarTextoConsentimiento(); });
    actualizarConsentimiento();

    // 3. Configurar formulario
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
            opt.setAttribute('data-precio', parseFloat(plan.precio_vigente ?? plan.precio).toFixed(2));
            opt.textContent = `${plan.nombre} (S/. ${parseFloat(plan.precio_vigente ?? plan.precio).toFixed(2)}${plan.en_oferta ? ' — oferta' : ''})`;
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

// ==== CONSENTIMIENTO BIOMÉTRICO (Ley 29733) ====
const MAYORIA_EDAD = 18;
let _textoConsentimiento = null;

// Edad en años cumplidos (sin new Date('AAAA-MM-DD'), que se desfasa por zona horaria)
function edadDesde(fecha) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '')) return null;
    const [a, m, d] = fecha.split('-').map(Number);
    const h = new Date();
    return h.getFullYear() - a - ((h.getMonth() + 1 < m || (h.getMonth() + 1 === m && h.getDate() < d)) ? 1 : 0);
}

// Adulto: celular, correo y dirección propios obligatorios. Menor: son opcionales (muchos no tienen) y se
// piden el correo y el celular de su apoderado, que recibe todo (bienvenida, Mi cuenta y avisos).
const esInscripcionMenor = () => document.getElementById('tipo_menor').checked;

function aplicarTipoInscripcion() {
    const menor = esInscripcionMenor();
    ['telefono', 'correo', 'direccion'].forEach(id => { document.getElementById(id).required = !menor; });
    ['apoderado_correo', 'apoderado_telefono'].forEach(id => { document.getElementById(id).required = menor; });
    document.querySelectorAll('.opcional-menor').forEach(x => x.classList.toggle('d-none', !menor));
    document.getElementById('titulo-datos').textContent = menor ? 'Datos del menor' : 'Datos Personales';
    document.getElementById('tipo-ayuda').innerHTML = menor
        ? '<i class="fas fa-info-circle me-1"></i>El celular y el correo del menor son opcionales. Los del <b>apoderado</b> son obligatorios: a su correo llegan la bienvenida, el acceso a Mi cuenta y los avisos de ingreso.'
        : '<i class="fas fa-info-circle me-1"></i>Para mayores de 18 años. Si la fecha de nacimiento es de un menor, el formulario cambia solo a "Menor de edad".';
    document.querySelectorAll('#formInscripcion [data-validar]').forEach(i => Validar.revisar(i, !!i.dataset.tocado));
    actualizarConsentimiento();
}

function actualizarConsentimiento() {
    const edad = edadDesde(document.getElementById('fecha_nacimiento').value);
    // Fecha de un menor con "Adulto" elegido: se pasa solo a la inscripción de menor
    if (edad !== null && edad >= 0 && edad < MAYORIA_EDAD && !esInscripcionMenor()) {
        document.getElementById('tipo_menor').checked = true;
        showToast(`Tiene ${edad} años: se cambió a inscripción de menor`, 'info');
        return aplicarTipoInscripcion();
    }
    const acepta = document.getElementById('consentimiento_biometrico').checked;
    document.getElementById('edad_texto').innerText = edad === null ? '' : (edad < 0 ? 'Fecha inválida' : `${edad} años${edad < MAYORIA_EDAD ? ' · menor de edad' : ''}`);
    const menor = esInscripcionMenor() || (edad !== null && edad >= 0 && edad < MAYORIA_EDAD);
    document.getElementById('bloque-apoderado').classList.toggle('d-none', !menor);
    if (menor && (edad === null || edad < 0)) document.getElementById('aviso-menor').innerHTML = '<i class="fas fa-child"></i> Inscripción de menor: su <b>padre, madre o tutor legal</b> debe estar presente. Indica la fecha de nacimiento del menor.';
    else if (menor) document.getElementById('aviso-menor').innerHTML = `<i class="fas fa-child"></i> Menor de edad (${edad} años): su <b>padre, madre o tutor legal</b> debe estar presente. Acepta los términos y, si lo desea, autoriza el rostro/huella.`;
    document.querySelectorAll('.btn-biometria').forEach(b => { b.disabled = !acepta; });
    // Si retira la autorización, se descarta lo capturado
    if (!acepta && (faceDescriptors.length || huellaCapturada)) {
        faceDescriptors = []; huellaCapturada = false;
        if (typeof cerrarRegistroFacialSplit === 'function') cerrarRegistroFacialSplit();
        Swal.fire('Biometría descartada', 'Sin autorización no se guardan el rostro ni la huella.', 'info');
    }
}

async function mostrarTextoConsentimiento() {
    try {
        if (!_textoConsentimiento) {
            const res = await fetch('/api/clientes/consentimiento/texto');
            _textoConsentimiento = await res.json();
            if (!res.ok) throw new Error(_textoConsentimiento.error || 'No se pudo cargar el texto');
        }
        const t = _textoConsentimiento;
        Swal.fire({
            title: 'Autorización de datos biométricos',
            html: `<div class="text-start small">${t.texto.map(p => `<p>${escaparHTML(p)}</p>`).join('')}<p class="text-muted">${escaparHTML(t.texto_menor)}</p><p class="text-muted mb-0">Versión ${escaparHTML(t.version)}</p></div>`,
            confirmButtonText: 'Entendido'
        });
    } catch (e) {
        _textoConsentimiento = null;
        Swal.fire('Error', e.message, 'error');
    }
}

// Valida en el navegador antes de capturar o enviar (el servidor vuelve a validar)
// Contrato: términos aceptados, fecha de nacimiento y, si es menor, su apoderado (aunque no autorice biometría)
function validarContratoLocal() {
    const edad = edadDesde(document.getElementById('fecha_nacimiento').value);
    if (edad === null || edad < 0) return 'Indica la fecha de nacimiento (para saber si es menor de edad).';
    if (esInscripcionMenor() && edad >= MAYORIA_EDAD) return `Tiene ${edad} años: elige "Adulto" arriba (la inscripción de menor es para menores de 18).`;
    if (edad < MAYORIA_EDAD) {
        if (document.getElementById('apoderado_nombre').value.trim().length < 5) return `Tiene ${edad} años: indica el nombre completo de su padre, madre o tutor.`;
        if (!/^[A-Za-z0-9]{8,12}$/.test(document.getElementById('apoderado_documento').value.trim())) return 'Indica el DNI o CE del apoderado.';
        if (!document.getElementById('apoderado_parentesco').value) return 'Indica el parentesco del apoderado.';
        if (!/^\S+@\S+\.\S+$/.test(document.getElementById('apoderado_correo').value.trim())) return 'Indica el correo del apoderado: con él entra a Mi cuenta y recibe los avisos.';
        if (!/^(\+?51)?9\d{8}$/.test(document.getElementById('apoderado_telefono').value.replace(/[\s-]/g, ''))) return 'Indica el celular del apoderado (9 dígitos, empieza con 9).';
    }
    if (!document.getElementById('acepta_terminos').checked) return 'Marca que la clienta (o su apoderado) acepta los términos y condiciones.';
    return null;
}

function validarConsentimientoLocal() {
    if (!document.getElementById('consentimiento_biometrico').checked) return 'Marca la autorización de datos biométricos antes de capturar.';
    const edad = edadDesde(document.getElementById('fecha_nacimiento').value);
    if (edad === null || edad < 0) return 'Indica una fecha de nacimiento válida (se necesita para saber si es menor de edad).';
    if (edad < MAYORIA_EDAD) {
        if (document.getElementById('apoderado_nombre').value.trim().length < 5) return 'Indica el nombre completo del padre, madre o tutor.';
        if (!/^[A-Za-z0-9]{8,12}$/.test(document.getElementById('apoderado_documento').value.trim())) return 'Indica el DNI o CE del apoderado.';
        if (!document.getElementById('apoderado_parentesco').value) return 'Indica el parentesco del apoderado.';
    }
    return null;
}

window.abrirRegistroFacialSplit = async function() {
    const problema = validarConsentimientoLocal();
    if (problema) return Swal.fire('Falta la autorización', problema, 'warning');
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
    const problema = validarConsentimientoLocal();
    if (problema) return Swal.fire('Falta la autorización', problema, 'warning');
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
        huella_capturada: huellaCapturada, // booleano
        fecha_nacimiento: document.getElementById('fecha_nacimiento').value,
        acepta: document.getElementById('consentimiento_biometrico').checked,
        acepta_terminos: document.getElementById('acepta_terminos').checked,
        apoderado_nombre: document.getElementById('apoderado_nombre').value.trim(),
        apoderado_documento: document.getElementById('apoderado_documento').value.trim(),
        apoderado_parentesco: document.getElementById('apoderado_parentesco').value,
        apoderado_correo: document.getElementById('apoderado_correo').value.trim(),
        apoderado_telefono: document.getElementById('apoderado_telefono').value.trim(),
        aviso_ingreso_apoderado: document.getElementById('aviso_ingreso_apoderado').checked
    };

    if (!datosRegistro.documento || !datosRegistro.nombre || !datosRegistro.membresia_tipo || !datosRegistro.metodo_pago) {
        Swal.fire('Datos incompletos', 'Llena DNI, Nombre, Tipo de Membresía y Método de Pago', 'warning');
        return;
    }

    const problemaContrato = validarContratoLocal();
    if (problemaContrato) return Swal.fire('Falta información', problemaContrato, 'warning');

    if (faceDescriptors.length === 0 && !huellaCapturada) {
        // La biometría es voluntaria (Ley 29733): se puede inscribir sin ella
        const sinBio = await Swal.fire({
            icon: 'question',
            title: 'Inscribir sin biometría',
            text: 'No se registró rostro ni huella. Su asistencia se marcará manualmente en "Asistencias". ¿Continuar?',
            showCancelButton: true, confirmButtonText: 'Sí, continuar', cancelButtonText: 'Volver'
        });
        if (!sinBio.isConfirmed) return;
    } else {
        const problema = validarConsentimientoLocal();
        if (problema) return Swal.fire('Falta la autorización', problema, 'warning');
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

