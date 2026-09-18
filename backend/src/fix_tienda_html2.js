const fs = require('fs');
let html = fs.readFileSync('frontend/views/gestion_tienda.html', 'utf8');

const regex = /<h5 class="fw-bold text-gf-pink mb-3"><i class="fas fa-image me-2"><\/i> Logo Principal<\/h5>[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/;

const newSection = `<h5 class="fw-bold mb-3 text-gf-pink"><i class="fas fa-images me-2"></i> Logo Principal y Galería</h5>
            <p class="text-secondary mb-4">Sube un nuevo logo o selecciona uno guardado en tu galería para que sea el logotipo activo del sistema y de la página web.</p>
            
            <div class="row mb-4">
              <div class="col-md-12">
                <div class="d-flex align-items-center mb-3">
                  <input type="file" class="form-control bg-dark text-white border-secondary me-2" id="inputLogo" accept="image/*" onchange="previewImagen(event)">
                  <button class="btn btn-gf-pink text-white text-nowrap fw-bold px-4" type="button" onclick="subirLogoALaGaleria()">Subir a Galería</button>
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

if(html.match(regex)) {
    html = html.replace(regex, newSection);
    
    // Fix mojibake once and for all:
    html = html.replace(/p\?gina/g, 'página');
    html = html.replace(/p\?gina/g, 'página');
    html = html.replace(/reemplazar&aacute;&aacute;/g, 'reemplazará');
    html = html.replace(/vac\?o/g, 'vacío');
    html = html.replace(/vaco/g, 'vacío');
    html = html.replace(/bot\?n/g, 'botón');
    html = html.replace(/botn/g, 'botón');
    html = html.replace(/har\? /g, 'hará ');
    html = html.replace(/har /g, 'hará ');
    html = html.replace(/Configuraci&oacute;n/g, 'Configuración');
    html = html.replace(/Gesti&oacute;n/g, 'Gestión');
    html = html.replace(/Cat&aacute;logo/g, 'Catálogo');

    fs.writeFileSync('frontend/views/gestion_tienda.html', html, 'utf8');
    console.log('Reemplazo de logo por galería EXITOSO.');
} else {
    console.log('NO HUBO COINCIDENCIA.');
}

