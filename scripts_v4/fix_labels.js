const fs = require('fs');
let html = fs.readFileSync('frontend/views/membresias.html', 'utf8');

// 1. Rename the button
html = html.replace('Nuevo Plan / Promo', 'Nuevo Plan');

// 2. Safely replace the labels globally in case my layout match fails
html = html.replace(/Fecha Inicio Promo/g, 'Fecha Inicio');
html = html.replace(/Fecha Fin Promo/g, 'Fecha Fin');

// 3. Fix the layout (put Fecha Inicio and Fecha Fin side by side)
// Let's find where `plan_precio` is
const regexLayout = /<div class="col-6 mb-3">\s*<label class="form-label text-white">Precio \(S\/\.\)<\/label>\s*<input type="number" step="0\.01" class="form-control bg-dark text-white border-secondary" id="plan_precio" required>\s*<\/div>\s*<div class="col-6 mb-3">\s*<label class="form-label text-white">Fecha Inicio<\/label>\s*<input type="date" class="form-control bg-dark text-white border-secondary" id="plan_inicio" required>\s*<\/div>\s*<div class="col-12 mb-3">\s*<label class="form-label text-white">Fecha Fin<\/label>/;

const newLayout = `<div class="col-12 mb-3">
                  <label class="form-label text-white">Precio (S/.)</label>
                  <input type="number" step="0.01" class="form-control bg-dark text-white border-secondary" id="plan_precio" required>
                </div>
              </div>
              <div class="row">
                <div class="col-6 mb-3">
                  <label class="form-label text-white">Fecha Inicio</label>
                  <input type="date" class="form-control bg-dark text-white border-secondary" id="plan_inicio" required>
                </div>
                <div class="col-6 mb-3">
                  <label class="form-label text-white">Fecha Fin</label>`;

if (regexLayout.test(html)) {
    html = html.replace(regexLayout, newLayout);
    console.log("Layout arreglado con exito.");
} else {
    console.log("No se pudo matchear el layout, pero se cambiaron los textos.");
}

fs.writeFileSync('frontend/views/membresias.html', html, 'utf8');
