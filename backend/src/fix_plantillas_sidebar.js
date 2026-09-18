const fs = require('fs');
let html = fs.readFileSync('frontend/views/rutinas.html', 'utf8');

const regexGrid = /<h5 class="fw-bold mb-3"><i class="fas fa-dumbbell me-2" style="color: var\(--gf-pink\);"><\/i> Mis Rutinas<\/h5>\s*<div class="row" id="grid-rutinas">[\s\S]*?Cargando rutinas\.\.\.<\/p>\s*<\/div>\s*<\/div>/;

const newLayout = `
      <div class="row">
        <div class="col-lg-8">
          <h5 class="fw-bold mb-3"><i class="fas fa-dumbbell me-2" style="color: var(--gf-pink);"></i> Mis Rutinas</h5>
          <div class="row" id="grid-rutinas">
            <div class="col-12 text-center text-muted py-5">
              <i class="fas fa-spinner fa-spin fa-2x mb-3"></i>
              <p>Cargando rutinas...</p>
            </div>
          </div>
        </div>
        <div class="col-lg-4">
          <div class="card bg-dark text-light border-secondary sticky-top" style="top: 20px;">
            <div class="card-header border-secondary">
              <h5 class="fw-bold mb-0" style="color: var(--gf-yellow);"><i class="fas fa-flask me-2"></i> Plantillas Rápidas</h5>
            </div>
            <div class="card-body p-2" id="sidebar-plantillas">
              <div class="text-center small text-muted my-3">Cargando plantillas...</div>
            </div>
            <div class="card-footer border-secondary text-center">
              <button class="btn btn-sm btn-outline-light w-100" onclick="abrirSelectorPlantillas()">Ver todas las plantillas</button>
            </div>
          </div>
        </div>
      </div>
`;

if(regexGrid.test(html)) {
    html = html.replace(regexGrid, newLayout);
    
    // Also remove the "Plantillas" button next to "Nueva Rutina"
    const headerBtnRegex = /<button class="btn btn-outline-light fw-bold"[^>]*onclick="abrirSelectorPlantillas\(\)"[^>]*>.*?<\/button>\s*/;
    html = html.replace(headerBtnRegex, '');
    
    fs.writeFileSync('frontend/views/rutinas.html', html, 'utf8');
    console.log('Layout restaurado: barra lateral derecha con las 3 plantillas y cuadrícula a la izquierda.');
} else {
    console.log('No se encontró el grid.');
}

