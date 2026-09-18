const fs = require('fs');

try {
    let html = fs.readFileSync('frontend/views/rutinas.html', 'utf8');

    const startStr = '<div class="table-container">';
    const endStr = '</table>\n      </div>'; // Or just find the end div
    
    // Instead of regex, let's use split/indexOf to be 100% safe
    const startIndex = html.indexOf(startStr);
    
    if (startIndex !== -1) {
        // find the closing </div> for the table-container
        const endTableIndex = html.indexOf('</table>', startIndex);
        const endContainerIndex = html.indexOf('</div>', endTableIndex) + 6;
        
        const oldContent = html.substring(startIndex, endContainerIndex);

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

        html = html.replace(oldContent, newLayout);
        
        // Remove duplicated <div class="content"> block if present
        const parts = html.split('<div class="content">');
        if (parts.length > 2) {
            html = parts[0] + '<div class="content">' + parts.slice(2).join('<div class="content">');
        }

        fs.writeFileSync('frontend/views/rutinas.html', html, 'utf8');
        console.log('REEMPLAZO EXITOSO.');
    } else {
        console.log('ERROR: No se encontró <div class="table-container"> en el archivo.');
    }
} catch (e) {
    console.error('CRASH:', e);
}

