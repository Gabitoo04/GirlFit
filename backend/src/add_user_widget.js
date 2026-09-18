const fs = require('fs');

let html = fs.readFileSync('frontend/views/dashboard.html', 'utf8');

const originalHeaderRegex = /<div class="d-flex justify-content-between align-items-center mb-4">\s*<h2 class="text-dark fw-bold m-0">Panel de Control<\/h2>\s*<button class="btn btn-biometria" onclick="vincularBiometria\(\)" id="btn-biometria">\s*<i class="fas fa-fingerprint me-2"><\/i> Vincular Huella\/Rostro\s*<\/button>\s*<\/div>/;

const newHeader = `<div class="d-flex justify-content-between align-items-center mb-4">
        <h2 class="text-dark fw-bold m-0">Panel de Control</h2>
        <div class="d-flex align-items-center gap-4">
          <div class="d-flex align-items-center gap-2 user-top-widget">
            <div class="text-end" style="line-height: 1.1;">
              <span class="d-block fw-bold user-display-name" style="font-size: 0.95rem;">Cargando...</span>
              <span class="d-block text-muted" style="font-size: 0.8rem;" id="user-display-profile">Perfil</span>
            </div>
            <i class="fas fa-user-circle fa-2x" style="color: var(--gf-pink);"></i>
          </div>
          <button class="btn btn-biometria" onclick="vincularBiometria()" id="btn-biometria">
            <i class="fas fa-fingerprint me-2"></i> Vincular Huella/Rostro
          </button>
        </div>
      </div>`;

html = html.replace(originalHeaderRegex, newHeader);
fs.writeFileSync('frontend/views/dashboard.html', html, 'utf8');
console.log('Agregado widget de usuario al dashboard.');

