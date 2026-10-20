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
            liberarDatosDni(); // datos de otro DNI
            if (val.length === 8 && /^\d+$/.test(val)) buscarDni(val);
        });
    }

    // 2a. Términos: se leen ANTES de aceptar (código al correo u hoja impresa firmada)
    iniciarTerminos();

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
// El nombre (y la fecha de nacimiento, si el servicio la trae) vienen de RENIEC y quedan bloqueados: el servidor
// también usa los datos oficiales al guardar. Si se cambia el DNI, se liberan para escribirlos de nuevo.
function liberarDatosDni() {
    ['nombres', 'apellidos', 'fecha_nacimiento'].forEach(id => {
        const el = document.getElementById(id);
        if (el && el.dataset.reniec) { el.value = ''; el.readOnly = false; delete el.dataset.reniec; el.dispatchEvent(new Event('change')); }
    });
    unirNombre('nombre');
    const marca = document.getElementById('nombre_reniec');
    if (marca) marca.innerHTML = '';
}

async function buscarDni(dni) {
    const nombreInput = document.getElementById('nombres');
    const apellidosInput = document.getElementById('apellidos');
    const fechaInput = document.getElementById('fecha_nacimiento');
    const marca = document.getElementById('nombre_reniec');
    if (!nombreInput) return;

    nombreInput.placeholder = 'Buscando datos en RENIEC...';
    try {
        const res = await fetch('/api/consultas/dni/' + dni);
        const data = await res.json().catch(() => ({}));
        if (document.getElementById('documento').value.trim() !== dni) return; // cambiaron el DNI mientras tanto
        if (res.ok && data.nombre_completo) {
            ponerNombre('nombre', data.nombres, [data.apellido_paterno, data.apellido_materno].filter(Boolean).join(' '));
            [nombreInput, apellidosInput].forEach(el => { el.readOnly = true; el.dataset.reniec = '1'; el.classList.remove('is-invalid'); });
            if (fechaInput && data.fecha_nacimiento) {
                fechaInput.value = data.fecha_nacimiento;
                fechaInput.readOnly = true;
                fechaInput.dataset.reniec = '1';
                fechaInput.dispatchEvent(new Event('change')); // edad, menor de edad y autorizaciones
            }
            if (marca) marca.innerHTML = '<i class="fas fa-lock me-1"></i>Validado con RENIEC' + (data.fecha_nacimiento ? ' (nombre y fecha de nacimiento)' : ' · escribe la fecha de nacimiento');
        } else {
            liberarDatosDni();
            Swal.fire('Atención', data.error || 'No se pudo consultar el DNI. Ingresa el nombre manualmente.', 'info');
        }
    } catch (e) {
        console.error(e);
        liberarDatosDni();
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

// =============================================
// TÉRMINOS: la clienta o su apoderado los lee en su celular (código al correo) o en papel (hoja firmada)
// =============================================
const medioTerminos = () => (document.getElementById('medio_hoja').checked ? 'hoja' : 'codigo');
const correoValido = (c) => /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/.test(c);
const conApoderado = () => !document.getElementById('bloque-apoderado').classList.contains('d-none');

// Correos a los que se puede enviar el código: el de la clienta y, si es menor, el de su apoderado
function actualizarCorreosTerminos() {
    const select = document.getElementById('correo_terminos');
    const propio = document.getElementById('correo').value.trim().toLowerCase();
    const apoderado = document.getElementById('apoderado_correo').value.trim().toLowerCase();
    const opciones = [];
    if (conApoderado() && correoValido(apoderado)) opciones.push([apoderado, `Apoderado: ${apoderado}`]);
    if (correoValido(propio) && propio !== apoderado) opciones.push([propio, `${conApoderado() ? 'Menor' : 'Clienta'}: ${propio}`]);
    const anterior = select.value;
    select.innerHTML = opciones.length
        ? opciones.map(([v, t]) => `<option value="${escaparHTML(v)}">${escaparHTML(t)}</option>`).join('')
        : '<option value="">Primero escribe el correo</option>';
    if (opciones.some(([v]) => v === anterior)) select.value = anterior;
}

function iniciarTerminos() {
    const cambiarMedio = () => {
        document.getElementById('zona-codigo').classList.toggle('d-none', medioTerminos() !== 'codigo');
        document.getElementById('zona-hoja').classList.toggle('d-none', medioTerminos() !== 'hoja');
    };
    document.querySelectorAll('input[name="medio_terminos"]').forEach(r => r.addEventListener('change', cambiarMedio));
    ['correo', 'apoderado_correo'].forEach(id => document.getElementById(id).addEventListener('input', actualizarCorreosTerminos));
    document.getElementById('correo_terminos').addEventListener('focus', actualizarCorreosTerminos);
    actualizarCorreosTerminos();

    document.getElementById('btn-imprimir-terminos').addEventListener('click', () => {
        const nombre = document.getElementById('nombre').value.trim();
        window.open('/api/inscripcion/terminos/pdf?modo=firma&nombre=' + encodeURIComponent(nombre), '_blank');
    });

    document.getElementById('btn-cartel-terminos').addEventListener('click', async () => {
        const r = await fetch('/api/inscripcion/terminos/enlace').then(x => x.json()).catch(() => null);
        if (r && r.local) {
            const s = await Swal.fire({ icon: 'warning', title: 'El QR solo funcionará en esta PC',
                html: `Apunta a <code>${escaparHTML(r.url)}</code>, que los celulares no pueden abrir. Pide al técnico configurar <b>WEB_URL_PUBLICA</b> en el .env con la dirección pública de la página web.`,
                showCancelButton: true, confirmButtonText: 'Abrir igual', cancelButtonText: 'Cancelar' });
            if (!s.isConfirmed) return;
        }
        window.open('/api/inscripcion/terminos/cartel', '_blank');
    });

    const boton = document.getElementById('btn-enviar-terminos');
    boton.addEventListener('click', async () => {
        actualizarCorreosTerminos();
        const correo = document.getElementById('correo_terminos').value;
        const estado = document.getElementById('estado-terminos');
        if (!correo) return Swal.fire('Falta el correo', 'Escribe el correo de la clienta o, si es menor, el de su apoderado. Si no tiene correo, usa la hoja impresa.', 'warning');
        // Si va al apoderado, el correo lo saluda a él
        const alApoderado = conApoderado() && correo === document.getElementById('apoderado_correo').value.trim().toLowerCase();
        const nombre = document.getElementById(alApoderado ? 'apoderado_nombre' : 'nombre').value.trim();
        boton.disabled = true;
        try {
            const res = await fetch('/api/inscripcion/terminos/codigo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ correo, nombre }) });
            const d = await res.json().catch(() => ({}));
            if (!res.ok) { boton.disabled = false; return Swal.fire('No se pudo enviar', d.error || 'Intenta de nuevo', 'warning'); }
            estado.innerHTML = `<i class="fas fa-check-circle text-success me-1"></i>Enviado a <b>${escaparHTML(d.correo)}</b>. Vence en ${d.vence_minutos} min.`;
            document.getElementById('codigo_terminos').focus();
            setTimeout(() => { boton.disabled = false; }, 60000); // un código por minuto
        } catch (e) { boton.disabled = false; Swal.fire('Error', 'No se pudo enviar el correo', 'error'); }
    });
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
    if (document.getElementById('correo_terminos')) actualizarCorreosTerminos();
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
    if (medioTerminos() === 'hoja') {
        if (!document.getElementById('acepta_terminos').checked) return 'Marca que la clienta (o su apoderado) firmó la hoja de términos.';
    } else {
        if (!document.getElementById('correo_terminos').value) return 'Envía los términos y el código al correo de la clienta o de su apoderado (o usa la hoja impresa).';
        if (!/^\d{6}$/.test(document.getElementById('codigo_terminos').value.trim())) return 'Escribe el código de 6 dígitos que le llegó con los términos.';
    }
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
    const guia = EscaneoFacial.crearGuia(document.getElementById('scan-guia'));
    btnIniciar.disabled = true;
    btnIniciar.innerText = 'Preparando cámara...';
    guia.texto('Preparando cámara...', 0);
    guia.texto('Encendiendo cámara...');

    try {
        if (!videoStreamSplit) videoStreamSplit = await EscaneoFacial.abrirCamara(document.getElementById('videoElement'));
    } catch (e) {
        console.error('Error de cámara:', e);
        Swal.fire('Error de cámara', EscaneoFacial.mensajeErrorCamara(e), 'error');
        cerrarRegistroFacialSplit();
        return;
    }

    try {
        guia.texto('Conectando con el motor facial...');
        await EscaneoFacial.verificarMotor();
    } catch (e) {
        console.error('Motor facial:', e);
        Swal.fire('Motor facial no disponible', e.message, 'error');
        cerrarRegistroFacialSplit();
        return;
    }

    btnIniciar.disabled = false;
    btnIniciar.innerText = faceDescriptors.length > 0 ? 'Repetir Escaneo' : 'Iniciar Escaneo';
    guia.texto('Listo. Pulse "Iniciar Escaneo"');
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

    const guia = EscaneoFacial.crearGuia(document.getElementById('scan-guia'));
    const btnIniciar = document.getElementById('btn-iniciar-escaneo');
    btnIniciar.disabled = true;
    btnIniciar.innerText = 'Escaneando rostro...';
    faceDescriptors = [];

    const control = controlEscaneo = { cancelado: false };
    try {
        const descriptores = await EscaneoFacial.escaneoGuiado({
            videoEl, canvasEl, control, guia
        });
        if (!descriptores) return; // cancelado al cerrar el panel
        faceDescriptors = descriptores;
        guia.texto('¡Rostro registrado!', 100);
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
        nombres: document.getElementById('nombres').value.trim(),
        apellidos: document.getElementById('apellidos').value.trim(),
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
        acepta_terminos: medioTerminos() === 'hoja' && document.getElementById('acepta_terminos').checked,
        codigo_terminos: medioTerminos() === 'codigo' ? document.getElementById('codigo_terminos').value.trim() : '',
        correo_terminos: medioTerminos() === 'codigo' ? document.getElementById('correo_terminos').value : '',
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

