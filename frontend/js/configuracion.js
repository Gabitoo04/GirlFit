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
