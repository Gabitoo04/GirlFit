const fs = require('fs');
let html = fs.readFileSync('frontend/views/gestion_tienda.html', 'utf8');

const galeriaHtml = `            <div class="row mb-2">
                <div class="col-12">
                    <h6 class="text-white mb-3">Tus Logos Guardados:</h6>
                    <div id="galeriaLogos" class="d-flex flex-wrap gap-3">
                        <div class="text-secondary">Cargando galería...</div>
                    </div>
                </div>
            </div>`;

const redesSocialesHtml = `            <hr class="border-secondary my-4">
            <h5 class="fw-bold text-gf-pink mb-3"><i class="fas fa-share-alt me-2"></i> Enlaces y Redes Sociales</h5>
            <p class="text-secondary mb-4">Coloca el link completo (con https://). Si lo dejas vacío, el botón en tu página web no hará nada.</p>
            <div class="row">
              <div class="col-md-6 mb-3">
                <label class="form-label text-white"><i class="fab fa-whatsapp text-success me-2"></i> Enlace WhatsApp</label>
                <input type="url" class="form-control bg-dark text-white border-secondary" id="linkWhatsApp" placeholder="https://wa.me/...">
              </div>
              <div class="col-md-6 mb-3">
                <label class="form-label text-white"><i class="fab fa-instagram text-warning me-2"></i> Enlace Instagram</label>
                <input type="url" class="form-control bg-dark text-white border-secondary" id="linkInstagram" placeholder="https://instagram.com/...">
              </div>
              <div class="col-md-6 mb-3">
                <label class="form-label text-white"><i class="fab fa-tiktok text-info me-2"></i> Enlace TikTok</label>
                <input type="url" class="form-control bg-dark text-white border-secondary" id="linkTiktok" placeholder="https://tiktok.com/...">
              </div>
              <div class="col-md-6 mb-3">
                <label class="form-label text-white"><i class="fab fa-facebook text-primary me-2"></i> Enlace Facebook</label>
                <input type="url" class="form-control bg-dark text-white border-secondary" id="linkFacebook" placeholder="https://facebook.com/...">
              </div>
            </div>`;

if (!html.includes('Enlaces y Redes Sociales')) {
    html = html.replace(galeriaHtml, galeriaHtml + '\n' + redesSocialesHtml);
    fs.writeFileSync('frontend/views/gestion_tienda.html', html, 'utf8');
    console.log('Restaurada la sección de redes sociales en gestion_tienda.html');
} else {
    console.log('La sección de redes sociales ya existe.');
}

