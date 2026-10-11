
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

document.addEventListener('DOMContentLoaded', () => {
    cargarConfigWeb();
    cargarGaleria();
});
