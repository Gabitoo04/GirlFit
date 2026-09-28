const fs = require('fs');

// 1. UPDATE HTML
let html = fs.readFileSync('frontend/views/membresias.html', 'utf8');

const regexHtml = /<div class="col-6 mb-3">\s*<label class="form-label text-white">Fecha Inicio<\/label>\s*<input type="date" class="form-control bg-dark text-white border-secondary" id="plan_inicio" required>\s*<\/div>\s*<div class="col-6 mb-3">\s*<label class="form-label text-white">Fecha Fin<\/label>\s*<input type="date" class="form-control bg-dark text-white border-secondary" id="plan_fin" required>\s*<input type="hidden" id="plan_dias">\s*<\/div>/;

const newHtml = `<div class="col-12 mb-3">
                  <label class="form-label text-white">Duración</label>
                  <select class="form-select bg-dark text-white border-secondary" id="plan_meses" required>
                    <option value="15">15 Días (Quincena)</option>
                    <option value="30" selected>1 Mes</option>
                    <option value="60">2 Meses</option>
                    <option value="90">3 Meses</option>
                    <option value="180">6 Meses</option>
                    <option value="365">1 Año</option>
                  </select>
                </div>`;

if(regexHtml.test(html)) {
  html = html.replace(regexHtml, newHtml);
  fs.writeFileSync('frontend/views/membresias.html', html, 'utf8');
  console.log("HTML actualizado a meses.");
} else {
  console.log("NO SE ENCONTRO PATRON HTML");
}

// 2. UPDATE JS
let js = fs.readFileSync('frontend/js/membresias.js', 'utf8');

const regexSubmit = /const fInicio = new Date\(document\.getElementById\('plan_inicio'\)\.value\);\s*const fFin = new Date\(document\.getElementById\('plan_fin'\)\.value\);\s*let calculoDias = 30; \/\/ default fallback\s*if \(fInicio && fFin && !isNaN\(fInicio\) && !isNaN\(fFin\)\) {\s*const diffTime = Math\.abs\(fFin - fInicio\);\s*calculoDias = Math\.ceil\(diffTime \/ \(1000 \* 60 \* 60 \* 24\)\) \|\| 1;\s*}/;

const replaceSubmit = `
        const calculoDias = parseInt(document.getElementById('plan_meses').value) || 30;`;

if(regexSubmit.test(js)) {
  js = js.replace(regexSubmit, replaceSubmit);
} else {
  console.log("NO SE ENCONTRO SUBMIT EN JS");
}

// Update edit
const regexEdit = /const hoy = new Date\(\);\s*const fFin = new Date\(\);\s*fFin\.setDate\(hoy\.getDate\(\) \+ \(plan\.duracion_dias \|\| 30\)\);\s*document\.getElementById\('plan_inicio'\)\.value = hoy\.toISOString\(\)\.split\('T'\)\[0\];\s*document\.getElementById\('plan_fin'\)\.value = fFin\.toISOString\(\)\.split\('T'\)\[0\];/;

const replaceEdit = `
    const planDias = plan.duracion_dias || 30;
    const selectMeses = document.getElementById('plan_meses');
    if (selectMeses) {
      // Find closest or exact match
      const options = Array.from(selectMeses.options).map(o => parseInt(o.value));
      const closest = options.reduce((prev, curr) => Math.abs(curr - planDias) < Math.abs(prev - planDias) ? curr : prev);
      selectMeses.value = closest;
    }`;

if(regexEdit.test(js)) {
  js = js.replace(regexEdit, replaceEdit);
} else {
  console.log("NO SE ENCONTRO EDIT EN JS");
}

// Update create
const regexCreate = /document\.getElementById\('plan_inicio'\)\.value = '';\s*document\.getElementById\('plan_fin'\)\.value = '';/;
const replaceCreate = `document.getElementById('plan_meses').value = '30';`;

if(regexCreate.test(js)) {
  js = js.replace(regexCreate, replaceCreate);
} else {
  console.log("NO SE ENCONTRO CREATE EN JS");
}

fs.writeFileSync('frontend/js/membresias.js', js, 'utf8');
console.log("JS actualizado a meses.");
