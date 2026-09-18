
document.addEventListener('DOMContentLoaded', () => {
    cargarConfigWeb();
});

let base64Logo = null;

function previewImagen(event) {
    const file = event.target.files[0];
    if (file) {
        const reader = new FileReader();
        reader.onload = function(e) {
            base64Logo = e.target.result;
            document.getElementById('previewLogo').src = base64Logo;
        };
        reader.readAsDataURL(file);
    }
}

async function cargarConfigWeb() {
    try {
        const res = await fetch('/api/config_web');
        const data = await res.json();
        if (data) {
            document.getElementById('linkWhatsapp').value = data.whatsapp || '';
            document.getElementById('linkInstagram').value = data.instagram || '';
            document.getElementById('linkTiktok').value = data.tiktok || '';
            document.getElementById('linkFacebook').value = data.facebook || '';
        }
    } catch (error) {
        console.error('Error cargando config web:', error);
    }
}

async function guardarConfigWeb() {
    const payload = {
        whatsapp: document.getElementById('linkWhatsapp').value,
        instagram: document.getElementById('linkInstagram').value,
        tiktok: document.getElementById('linkTiktok').value,
        facebook: document.getElementById('linkFacebook').value,
        logoBase64: base64Logo
    };

    try {
        const res = await fetch('/api/config_web', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data.success) {
            showToast('Configuraci\u00F3n web guard\u00EDad\u00EDa correctamente', 'success');
            // Recargar imagen global del sidebar por si acaso
            const sidebarLogos = document.querySelectorAll('.logo-sidebar');
            sidebarLogos.forEach(img => {
                img.src = '/img/logo.png?v=' + new Date().getTime();
            });
            base64Logo = null; // reset
        } else {
            showToast(data.error || 'Error al guardar', 'error');
        }
    } catch (error) {
        showToast('Error de conexi\u00F3n al guardar configuración', 'error');
    }
}

