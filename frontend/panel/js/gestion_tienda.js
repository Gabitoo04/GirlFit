
document.addEventListener('DOMContentLoaded', () => {
    cargarConfigWeb();
});


let base64Logo = null;

async function cargarGaleria() {
    try {
        const res = await fetch('/api/logos');
        const files = await res.json();
        const container = document.getElementById('galeriaLogos');

        if (files.length === 0) {
            container.innerHTML = '<div class="text-secondary">No hay logos en la galería.</div>';
            return;
        }

                container.innerHTML = files.map(f => `
            <div class="card border p-2 text-center" style="width: 150px; position: relative;">
                <button type="button" class="btn btn-sm btn-danger position-absolute top-0 end-0 m-1" data-on-click="eliminarLogo" data-args="${accionArgs(String(f))}" style="z-index: 10;"><i class="fas fa-trash"></i></button>
                <img src="/img/logos/${f}" class="img-fluid rounded mb-2" style="max-height: 80px; object-fit: contain;">
                <button type="button" class="btn btn-sm btn-outline-primary w-100 mt-auto" data-on-click="seleccionarLogo" data-args="${accionArgs(String(f))}">Usar como activo</button>
            </div>
        `).join('');
    } catch (e) {
        console.error(e);
        document.getElementById('galeriaLogos').innerHTML = '<div class="text-danger">Error cargando galería.</div>';
    }
}


async function eliminarLogo(filename) {
    const confirmResult = await Swal.fire({
        title: 'Confirmación',
        text: '¿Estás seguro de que quieres eliminar este logo de la galería?',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: 'var(--gf-pink)',
        cancelButtonColor: '#6c757d',
        confirmButtonText: 'Sí, continuar',
        cancelButtonText: 'Cancelar'
    });
    if (!confirmResult.isConfirmed) return;
    try {
        const res = await fetch('/api/logos/' + filename, { method: 'DELETE' });
        const data = await res.json();
        if (data.success) {
            showToast('Logo eliminado de la galería', 'success');
            cargarGaleria();
        } else {
            showToast(data.error || 'Error', 'error');
        }
    } catch (e) {
        showToast('Error de conexión', 'error');
    }
}

async function seleccionarLogo(filename) {
    try {
        const res = await fetch('/api/logos/set_active', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ filename })
        });
        const data = await res.json();
        if (data.success) {
            showToast('Logotipo activo actualizado!', 'success');
            // Refrescar imágenes
            const logos = document.querySelectorAll('.logo-sidebar');
            logos.forEach(img => img.src = '/img/logo.png?v=' + Date.now());
            document.querySelectorAll('link[rel="icon"]').forEach(l => { l.href = '/img/logo.png?v=' + Date.now(); });
        } else {
            showToast(data.error || 'Error', 'error');
        }
    } catch (e) {
        showToast('Error de conexión', 'error');
    }
}

async function subirLogoALaGaleria() {
    if (!base64Logo) return showToast('Selecciona un archivo primero', 'error');

    try {
        const res = await fetch('/api/logos/upload', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ logo_base64: base64Logo })
        });
        const data = await res.json();
        if (data.success) {
            showToast('Logo subido a la galería', 'success');
            document.getElementById('inputLogo').value = '';
            base64Logo = null;
            cargarGaleria();
        } else {
            showToast(data.error || 'Error subiendo', 'error');
        }
    } catch (e) {
        showToast('Error de conexión', 'error');
    }
}

function previewImagen(event) {
    const file = event.target.files[0];
    if (file) {
        const reader = new FileReader();
        reader.onload = function(e) {
            base64Logo = e.target.result;
        };
        reader.readAsDataURL(file);
    }
}

async function cargarConfigWeb() {
    try {
        const res = await fetch('/api/config_web');
        const data = await res.json();
        if (data) {
            if(document.getElementById('linkWhatsApp')) document.getElementById('linkWhatsApp').value = data.whatsapp || '';
            if(document.getElementById('linkInstagram')) document.getElementById('linkInstagram').value = data.instagram || '';
            if(document.getElementById('linkTiktok')) document.getElementById('linkTiktok').value = data.tiktok || '';
            if(document.getElementById('linkFacebook')) document.getElementById('linkFacebook').value = data.facebook || '';
            if(document.getElementById('contactoTelefono')) document.getElementById('contactoTelefono').value = data.telefono || '';
            if(document.getElementById('contactoCorreo')) document.getElementById('contactoCorreo').value = data.correo || '';
        }
    } catch (e) { console.error(e); }
}

async function guardarConfiguracion(e) {
    e.preventDefault();
    const payload = {
        whatsapp: document.getElementById('linkWhatsApp')?.value || '',
        instagram: document.getElementById('linkInstagram')?.value || '',
        tiktok: document.getElementById('linkTiktok')?.value || '',
        facebook: document.getElementById('linkFacebook')?.value || '',
        telefono: (document.getElementById('contactoTelefono')?.value || '').trim().slice(0, 20),
        correo: (document.getElementById('contactoCorreo')?.value || '').trim().slice(0, 150)
    };

    try {
        const res = await fetch('/api/config_web', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data.success) {
            showToast('Redes sociales guardadas', 'success');
        } else {
            showToast(data.error || 'Error', 'error');
        }
    } catch (error) {
        showToast('Error de conexión', 'error');
    }
}

// =============================================
// Video del inicio de la página web
// =============================================
// Los marcados se reproducen en el inicio, en el orden de la lista; sin ninguno se ve la foto de portada.
let videosData = [];

async function cargarVideos() {
    const galeria = document.getElementById('galeriaVideos');
    try {
        const res = await fetch('/api/videos_inicio');
        videosData = await res.json();
        if (!res.ok) throw new Error(videosData.error || 'No se pudieron cargar los videos');
        galeria.innerHTML = !videosData.length
            ? '<div class="text-secondary">Aún no hay videos. En el inicio se muestra la foto de portada.</div>'
            : videosData.map(v => `
            <div class="card shadow-sm" style="width: 220px;">
                <video src="${escaparHTML(v.url)}" muted preload="metadata" playsinline style="width:100%;height:124px;object-fit:cover;background:#000;border-radius:6px 6px 0 0;"></video>
                <div class="card-body p-2">
                    <div class="form-check form-switch mb-1">
                        <input class="form-check-input" type="checkbox" id="vid_${escaparHTML(v.archivo)}" ${v.activo ? 'checked' : ''} data-on-change="elegirVideosInicio">
                        <label class="form-check-label small fw-bold" for="vid_${escaparHTML(v.archivo)}">${v.activo ? 'Se muestra en el inicio' : 'Mostrar en el inicio'}</label>
                    </div>
                    <div class="d-flex justify-content-between align-items-center">
                        <small class="text-muted">${v.mb} MB</small>
                        <button type="button" class="btn btn-sm btn-outline-danger" title="Eliminar" data-on-click="eliminarVideoInicio" data-args="${accionArgs(v.archivo)}"><i class="fas fa-trash"></i></button>
                    </div>
                </div>
            </div>`).join('');
        // Vista previa al pasar el mouse
        galeria.querySelectorAll('video').forEach(vid => {
            vid.addEventListener('mouseenter', () => vid.play().catch(() => {}));
            vid.addEventListener('mouseleave', () => { vid.pause(); vid.currentTime = 0; });
        });
    } catch (e) {
        galeria.innerHTML = `<div class="text-danger">${escaparHTML(e.message)}</div>`;
    }
}

async function elegirVideosInicio() {
    const archivos = videosData.filter(v => document.getElementById('vid_' + v.archivo)?.checked).map(v => v.archivo);
    const res = await fetch('/api/videos_inicio/activos', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ archivos }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { showToast(d.error || 'No se pudo guardar', 'error'); return cargarVideos(); }
    showToast(archivos.length ? `Inicio con ${archivos.length} video(s)` : 'Inicio sin video: se muestra la foto', 'success');
    cargarVideos();
}

async function eliminarVideoInicio(archivo) {
    const r = await Swal.fire({ icon: 'warning', title: 'Eliminar video', text: 'Se borrará el archivo y dejará de verse en la página web.', showCancelButton: true, confirmButtonColor: '#d33', confirmButtonText: 'Eliminar', cancelButtonText: 'Cancelar' });
    if (!r.isConfirmed) return;
    const res = await fetch('/api/videos_inicio/' + encodeURIComponent(archivo), { method: 'DELETE' });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return showToast(d.error || 'No se pudo eliminar', 'error');
    showToast('Video eliminado', 'success');
    cargarVideos();
}

// Se envía el archivo tal cual (sin base64) mostrando el avance de la subida
function subirVideoInicio() {
    const input = document.getElementById('inputVideo');
    const archivo = input.files[0];
    if (!archivo) return showToast('Elige un video primero', 'warning');
    if (!/^video\/(mp4|webm)$/.test(archivo.type)) return showToast('El video debe ser MP4 o WEBM', 'warning');
    if (archivo.size > 40 * 1024 * 1024) return showToast('El video pesa más de 40 MB', 'warning');
    const boton = document.getElementById('btnSubirVideo');
    const barra = document.getElementById('progresoVideo');
    const relleno = barra.querySelector('.progress-bar');
    boton.disabled = true;
    barra.classList.remove('d-none');
    relleno.style.width = '0%';
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/videos_inicio');
    xhr.setRequestHeader('Content-Type', archivo.type);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) relleno.style.width = Math.round(e.loaded / e.total * 100) + '%'; };
    xhr.onloadend = () => {
        boton.disabled = false;
        barra.classList.add('d-none');
        let d = {};
        try { d = JSON.parse(xhr.responseText); } catch (e) { /* sin cuerpo */ }
        if (xhr.status >= 200 && xhr.status < 300) {
            input.value = '';
            showToast('Video subido. Márcalo para mostrarlo en el inicio.', 'success');
            cargarVideos();
        } else {
            showToast(d.error || 'No se pudo subir el video', 'error');
        }
    };
    xhr.send(archivo);
}

document.addEventListener('DOMContentLoaded', () => {
    cargarConfigWeb();
    cargarGaleria();
    cargarVideos();
    document.getElementById('btnSubirVideo').addEventListener('click', subirVideoInicio);
});


// ===== Aforo en la página web =====
async function cargarAforoPanel() {
    try {
        const res = await fetch('/api/aforo');
        const a = await res.json();
        if (!res.ok) throw new Error(a.error);
        document.getElementById('aforoActivo').checked = a.activo;
        document.getElementById('aforoMaximo').value = a.maximo;
        document.getElementById('aforoMinutos').value = a.minutos;
        document.getElementById('aforoAhora').textContent = a.ahora && a.ahora.activo
            ? `Ahora: ${a.ahora.personas} persona(s) · ${a.ahora.nivel} (${a.ahora.porcentaje}% de la capacidad).`
            : 'Oculto en la web.';
    } catch (e) { document.getElementById('aforoAhora').textContent = 'No se pudo cargar el aforo.'; }
}
document.addEventListener('DOMContentLoaded', () => {
    if (!document.getElementById('btnGuardarAforo')) return;
    cargarAforoPanel();
    document.getElementById('btnGuardarAforo').addEventListener('click', async () => {
        const res = await fetch('/api/aforo', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
            activo: document.getElementById('aforoActivo').checked,
            maximo: document.getElementById('aforoMaximo').value,
            minutos: document.getElementById('aforoMinutos').value }) });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) return Swal.fire('Revisa los datos', d.error || 'No se pudo guardar', 'warning');
        showToast('Aforo guardado: la web se actualiza sola', 'success');
        cargarAforoPanel();
    });
});
