const fs = require('fs');

let js = fs.readFileSync('frontend/js/gestion_tienda.js', 'utf8');

// Replace the old save functionality
const newLogic = `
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

        container.innerHTML = files.map(f => \`
            <div class="card bg-dark border-secondary p-2 text-center" style="width: 150px;">
                <img src="/img/logos/\${f}" class="img-fluid rounded mb-2" style="max-height: 80px; object-fit: contain;">
                <button class="btn btn-sm btn-outline-primary w-100 mt-auto" onclick="seleccionarLogo('\${f}')">Usar como activo</button>
            </div>
        \`).join('');
    } catch (e) {
        console.error(e);
        document.getElementById('galeriaLogos').innerHTML = '<div class="text-danger">Error cargando galería.</div>';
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
            body: JSON.stringify({ base64: base64Logo })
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
        }
    } catch (e) { console.error(e); }
}

async function guardarConfiguracion(e) {
    e.preventDefault();
    const payload = {
        whatsapp: document.getElementById('linkWhatsApp')?.value || '',
        instagram: document.getElementById('linkInstagram')?.value || '',
        tiktok: document.getElementById('linkTiktok')?.value || '',
        facebook: document.getElementById('linkFacebook')?.value || ''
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
`;

// Replace all code after the imports/listeners logic
js = js.replace(/let base64Logo = null;[\s\S]*$/, newLogic);
fs.writeFileSync('frontend/js/gestion_tienda.js', js, 'utf8');
console.log('JS de gestion_tienda actualizado con la lógica de galería.');

