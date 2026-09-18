// =============================================
// GIRL FIT - Módulo de Configuración
// =============================================

document.addEventListener('DOMContentLoaded', () => {
    cargarConfigGym();
});

async function cargarConfigGym() {
    try {
        const res = await fetch('/api/config_web');
        const config = await res.json();
        
        // Asignar valores a los inputs si existen
        if (config.gym_name) document.getElementById('gym_name').value = config.gym_name;
        if (config.gym_ruc) document.getElementById('gym_ruc').value = config.gym_ruc;
        if (config.gym_phone) document.getElementById('gym_phone').value = config.gym_phone;
        if (config.gym_address) document.getElementById('gym_address').value = config.gym_address;
        if (config.gym_footer) document.getElementById('gym_footer').value = config.gym_footer;
        
    } catch (error) {
        console.error('Error cargando la configuración:', error);
    }
}

window.guardarConfigGym = async function(e) {
    e.preventDefault();
    
    const btnSubmit = document.querySelector('#formGymConfig button[type="submit"]');
    const originalText = btnSubmit.innerHTML;
    btnSubmit.innerHTML = '<i class="fas fa-spinner fa-spin me-2"></i> Guardando...';
    btnSubmit.disabled = true;
    
    const data = {
        gym_name: document.getElementById('gym_name').value,
        gym_ruc: document.getElementById('gym_ruc').value,
        gym_phone: document.getElementById('gym_phone').value,
        gym_address: document.getElementById('gym_address').value,
        gym_footer: document.getElementById('gym_footer').value
    };
    
    try {
        const res = await fetch('/api/config_web', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        });
        
        if (res.ok) {
            showToast('Datos del gimnasio actualizados', 'success');
        } else {
            showToast('Error al guardar los datos', 'error');
        }
    } catch (error) {
        showToast('Error de conexión', 'error');
    } finally {
        btnSubmit.innerHTML = originalText;
        btnSubmit.disabled = false;
    }
};

