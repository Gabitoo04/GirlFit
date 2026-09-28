const fs = require('fs');
let js = fs.readFileSync('frontend/js/membresias.js', 'utf8');

const regexSubmit = /const data = {\s*nombre: document\.getElementById\('plan_nombre'\)\.value,\s*precio: document\.getElementById\('plan_precio'\)\.value,\s*duracion_dias: document\.getElementById\('plan_dias'\)\.value,\s*beneficios: document\.getElementById\('plan_beneficios'\)\.value,\s*estado: document\.getElementById\('plan_estado'\)\.value\s*};/;

const replaceSubmit = `
        const fInicio = new Date(document.getElementById('plan_inicio').value);
        const fFin = new Date(document.getElementById('plan_fin').value);
        let calculoDias = 30; // default fallback
        if (fInicio && fFin && !isNaN(fInicio) && !isNaN(fFin)) {
            const diffTime = Math.abs(fFin - fInicio);
            calculoDias = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) || 1;
        }

        const data = {
          nombre: document.getElementById('plan_nombre').value,
          precio: document.getElementById('plan_precio').value,
          duracion_dias: calculoDias,
          beneficios: document.getElementById('plan_beneficios').value,
          estado: document.getElementById('plan_estado').value
        };`;

if(regexSubmit.test(js)) {
    js = js.replace(regexSubmit, replaceSubmit);
    console.log("Calculo en submit actualizado.");
} else {
    console.log("NO ENCONTRADO EN SUBMIT");
}

// Ensure the edit modal sets dates correctly based on the current duracion_dias
const regexEdit = /document\.getElementById\('plan_dias'\)\.value = plan\.duracion_dias;/;
const replaceEdit = `
    const hoy = new Date();
    const fFin = new Date();
    fFin.setDate(hoy.getDate() + (plan.duracion_dias || 30));
    document.getElementById('plan_inicio').value = hoy.toISOString().split('T')[0];
    document.getElementById('plan_fin').value = fFin.toISOString().split('T')[0];
`;

if(regexEdit.test(js)) {
    js = js.replace(regexEdit, replaceEdit);
    console.log("Calculo en edit actualizado.");
} else {
    console.log("NO ENCONTRADO EN EDIT");
}

fs.writeFileSync('frontend/js/membresias.js', js, 'utf8');
