const fs = require('fs');

let html = fs.readFileSync('frontend/views/rutinas.html', 'utf8');

// 1. Re-add the "Plantillas" button next to "Nueva Rutina"
const buttonRegex = /<button class="btn btn-gym fw-bold" onclick="abrirModalCrearRutina\(\)"><i class="fas fa-plus me-2"><\/i> Nueva Rutina<\/button>/;
const newButtons = `<div class="d-flex gap-2">
            <button class="btn btn-outline-light fw-bold" style="border-color: var(--gf-yellow); color: var(--gf-yellow);" onclick="abrirSelectorPlantillas()"><i class="fas fa-flask me-2"></i> Plantillas</button>
            <button class="btn btn-gym fw-bold" onclick="abrirModalCrearRutina()"><i class="fas fa-plus me-2"></i> Nueva Rutina</button>
          </div>`;

if(buttonRegex.test(html)) {
    html = html.replace(buttonRegex, newButtons);
}

// 2. Remove the right sidebar and set the main grid to full width
const layoutRegex = /<div class="row">\s*<div class="col-lg-8">([\s\S]*?)<\/div>\s*<div class="col-lg-4">[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/;

if(layoutRegex.test(html)) {
    // Extract everything inside col-lg-8 and put it inside a single container
    const match = html.match(layoutRegex);
    const innerContent = match[1];
    
    html = html.replace(layoutRegex, innerContent);
}

fs.writeFileSync('frontend/views/rutinas.html', html, 'utf8');
console.log('Botón Plantillas agregado y tabla lateral eliminada.');

