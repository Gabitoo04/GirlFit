const fs = require('fs');

try {
    let html = fs.readFileSync('frontend/views/rutinas.html', 'utf8');

    // 1. Añadir el botón de Plantillas al lado de Nueva Rutina
    const oldHeader = `<div class="d-flex align-items-center gap-4">
          <div class="d-flex align-items-center gap-2 user-top-widget">
            <div class="text-end" style="line-height: 1.1;">
              <span class="d-block fw-bold user-display-name" style="font-size: 0.95rem;">Cargando...</span>
              <span class="d-block text-muted" style="font-size: 0.8rem;" id="user-display-profile">Perfil</span>
            </div>
            <i class="fas fa-user-circle fa-2x" style="color: var(--gf-pink);"></i>
          </div>
          <button class="btn btn-gym fw-bold" onclick="abrirModalCrearRutina()"><i class="fas fa-plus me-2"></i> Nueva 
Rutina</button>
        </div>`;

    const newHeader = `<div class="d-flex align-items-center gap-4">
          <div class="d-flex align-items-center gap-2 user-top-widget">
            <div class="text-end" style="line-height: 1.1;">
              <span class="d-block fw-bold user-display-name" style="font-size: 0.95rem;">Cargando...</span>
              <span class="d-block text-muted" style="font-size: 0.8rem;" id="user-display-profile">Perfil</span>
            </div>
            <i class="fas fa-user-circle fa-2x" style="color: var(--gf-pink);"></i>
          </div>
          <div class="d-flex gap-2">
            <button class="btn btn-outline-light fw-bold" style="border-color: var(--gf-yellow); color: var(--gf-yellow);" onclick="abrirSelectorPlantillas()"><i class="fas fa-flask me-2"></i> Plantillas</button>
            <button class="btn btn-gym fw-bold" onclick="abrirModalCrearRutina()"><i class="fas fa-plus me-2"></i> Nueva Rutina</button>
          </div>
        </div>`;
    
    // Sometimes powershell linebreaks can be tricky, let's use a regex to match the top-right widget area
    html = html.replace(/<div class="d-flex align-items-center gap-4">[\s\S]*?Nueva\s*Rutina<\/button>\s*<\/div>/, newHeader);


    // 2. Remove the row/col-lg-8/col-lg-4 layout I injected, and replace with a simple col-12 grid
    const oldLayout = /<div class="row">\s*<div class="col-lg-8">[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/;
    
    const newGrid = `
      <h5 class="fw-bold mb-3"><i class="fas fa-dumbbell me-2" style="color: var(--gf-pink);"></i> Mis Rutinas</h5>
      <div class="row" id="grid-rutinas">
        <div class="col-12 text-center text-muted py-5">
          <i class="fas fa-spinner fa-spin fa-2x mb-3"></i>
          <p>Cargando rutinas...</p>
        </div>
      </div>
`;
    
    html = html.replace(oldLayout, newGrid);

    fs.writeFileSync('frontend/views/rutinas.html', html, 'utf8');
    console.log('HTML header and layout updated successfully.');
} catch (e) {
    console.error(e);
}

