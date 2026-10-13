// Sincronizar el estado del botón de tema en esta vista
function syncConfigThemeButton() {
    const isDark = document.documentElement.classList.contains('dark-theme');
    const configBtn = document.getElementById('btn-config-theme');
    const configText = document.getElementById('theme-status-text');
    
    if(configBtn && configText) {
        if (isDark) {
            configBtn.innerHTML = '<i class="fas fa-sun me-2"></i> Cambiar a Modo Claro';
            configBtn.className = 'btn btn-light fw-bold text-dark';
            configText.innerHTML = 'Modo actual: <b>Oscuro</b>';
        } else {
            configBtn.innerHTML = '<i class="fas fa-moon me-2"></i> Cambiar a Modo Oscuro';
            configBtn.className = 'btn btn-dark fw-bold';
            configText.innerHTML = 'Modo actual: <b>Claro</b>';
        }
    }
}

document.addEventListener('DOMContentLoaded', () => {
    syncConfigThemeButton();
    
    // Interceptar el clic para actualizar el UI inmediatamente
    const btn = document.getElementById('btn-config-theme');
    if(btn) {
        btn.addEventListener('click', () => {
            setTimeout(syncConfigThemeButton, 50);
        });
    }
});


// ===== Datos del Gimnasio (razón social, RUC...) =====
async function cargarEmpresa() {
    const form = document.getElementById('formEmpresa');
    if (!form) return;
    try {
        const res = await fetch('/api/empresa');
        const e = await res.json();
        if (!res.ok) throw new Error(e.error);
        document.getElementById('emp_razon').value = e.razon_social || '';
        document.getElementById('emp_ruc').value = e.ruc || '';
        document.getElementById('emp_tel').value = e.telefono || '';
        document.getElementById('emp_dir').value = e.direccion || '';
        document.getElementById('emp_correo').value = e.correo || '';
        document.getElementById('empresa-ejemplo').classList.toggle('d-none', !e.ejemplo);
    } catch (err) { /* sin permiso o sin conexión: el formulario queda vacío */ }
}

document.addEventListener('DOMContentLoaded', () => {
    cargarEmpresa();
    const form = document.getElementById('formEmpresa');
    if (!form) return;
    form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const boton = document.getElementById('emp_guardar');
        boton.disabled = true;
        try {
            const res = await fetch('/api/empresa', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
                razon_social: document.getElementById('emp_razon').value, ruc: document.getElementById('emp_ruc').value,
                telefono: document.getElementById('emp_tel').value, direccion: document.getElementById('emp_dir').value,
                correo: document.getElementById('emp_correo').value }) });
            const d = await res.json().catch(() => ({}));
            if (!res.ok) return Swal.fire('Revisa los datos', d.error || 'No se pudo guardar', 'warning');
            document.getElementById('empresa-ejemplo').classList.add('d-none');
            showToast('Datos del gimnasio guardados', 'success');
        } finally { boton.disabled = false; }
    });
});
