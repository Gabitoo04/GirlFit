const fs = require('fs');
let html = fs.readFileSync('frontend/views/rutinas.html', 'utf8');

// The original table layout we want to replace
const oldTablePattern = /<div class="table-container">[\s\S]*?<\/table>\s*<\/div>/;

const newLayout = `
      <div class="row">
        <div class="col-lg-8">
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
      </div>`;

if (oldTablePattern.test(html)) {
    html = html.replace(oldTablePattern, newLayout);
    console.log('Layout reemplazado con éxito.');
} else {
    console.log('No se encontró el layout de la tabla.');
}

// Clean up duplicate content div if it exists
let parts = html.split('<div class="content">');
if (parts.length > 2) {
    console.log('Limpiando <div class="content"> duplicados...');
    // We want to keep everything before the first <div class="content">,
    // and ONLY the content of the LAST <div class="content"> because the first one is likely broken/duplicated.
    html = parts[0] + '<div class="content">' + parts.slice(2).join('<div class="content">');
}

fs.writeFileSync('frontend/views/rutinas.html', html, 'utf8');
console.log('HTML de rutinas actualizado.');

