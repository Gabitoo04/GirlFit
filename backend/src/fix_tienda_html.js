const fs = require('fs');

let html = fs.readFileSync('frontend/views/gestion_tienda.html', 'utf8');

const originalLogoSection = /<h5 class="fw-bold mb-3 text-white"><i class="fas fa-image me-2"><\/i> Logo Principal<\/h5>[\s\S]*?<div class="col-md-8 d-flex align-items-center">[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/;

const newLogoSection = `<h5 class="fw-bold mb-3 text-white"><i class="fas fa-images me-2"></i> Logo Principal y Galería</h5>
            <p class="text-secondary mb-4">Sube un nuevo logo o selecciona uno guardado en tu galería para que sea el logotipo activo del sistema y de la página web.</p>
            
            <div class="row mb-4">
              <div class="col-md-12">
                <div class="d-flex align-items-center mb-3">
                  <input type="file" class="form-control bg-dark text-white border-secondary me-2" id="inputLogo" accept="image/*" onchange="previewImagen(event)">
                  <button class="btn btn-gym text-nowrap fw-bold" type="button" onclick="subirLogoALaGaleria()">Subir a Galería</button>
                </div>
              </div>
            </div>

            <div class="row mb-2">
                <div class="col-12">
                    <h6 class="text-white mb-3">Tus Logos Guardados:</h6>
                    <div id="galeriaLogos" class="d-flex flex-wrap gap-3">
                        <div class="text-secondary">Cargando galería...</div>
                    </div>
                </div>
            </div>`;

html = html.replace(originalLogoSection, newLogoSection);
fs.writeFileSync('frontend/views/gestion_tienda.html', html, 'utf8');
console.log('HTML de gestion_tienda actualizado con la galería.');

