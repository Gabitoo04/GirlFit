const fs = require('fs');
let html = fs.readFileSync('frontend/views/membresias.html', 'utf8');

// Change the button back to abrirCrearPlan and rename to "Nuevo Plan / Promo"
html = html.replace(/onclick="abrirModalCrearMembresia\(\)"([^>]*>\s*<i[^>]*>\s*<\/i>\s*)Nueva Membres[íi]a/g, 'onclick="abrirCrearPlan()"$1Nuevo Plan / Promo');

// Now, update the modalEditarPlan to have Date Selectors instead of "Duracion Dias"
// We will replace plan_dias with plan_inicio and plan_fin
const duracionRegex = /<label class="form-label text-white">Duraci[^<]*<\/label>\s*<input type="number" class="form-control bg-dark text-white border-secondary" id="plan_dias" required>/;
const dateSelectors = `<label class="form-label text-white">Fecha Inicio Promo</label>
                  <input type="date" class="form-control bg-dark text-white border-secondary" id="plan_inicio" required>
                </div>
                <div class="col-12 mb-3">
                  <label class="form-label text-white">Fecha Fin Promo</label>
                  <input type="date" class="form-control bg-dark text-white border-secondary" id="plan_fin" required>
                  <input type="hidden" id="plan_dias">`;

html = html.replace(duracionRegex, dateSelectors);

fs.writeFileSync('frontend/views/membresias.html', html, 'utf8');
console.log("HTML actualizado para usar fechas en el creador de planes.");
