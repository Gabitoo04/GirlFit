const fs = require('fs');
let js = fs.readFileSync('frontend/js/membresias.js', 'utf8');

const regexSubmit = /const data = {\s*nombre: document\.getElementById\('plan_nombre'\)\.value,\s*precio: parseFloat\(document\.getElementById\('plan_precio'\)\.value\),\s*duracion_dias: parseInt\(document\.getElementById\('plan_dias'\)\.value\),\s*beneficios: document\.getElementById\('plan_beneficios'\)\.value,\s*estado: document\.getElementById\('plan_estado'\)\.value\s*};/;

const replaceSubmit = `
  const fInicio = new Date(document.getElementById('plan_inicio').value);
  const fFin = new Date(document.getElementById('plan_fin').value);
  const diffTime = Math.abs(fFin - fInicio);
  const calculoDias = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) || 1;

  const data = {
    nombre: document.getElementById('plan_nombre').value,
    precio: parseFloat(document.getElementById('plan_precio').value),
    duracion_dias: calculoDias,
    beneficios: document.getElementById('plan_beneficios').value,
    estado: document.getElementById('plan_estado').value
  };`;

js = js.replace(regexSubmit, replaceSubmit);

// Update abrirCrearPlan to reset the new dates
const regexOpen = /document\.getElementById\('plan_dias'\)\.value = '';/;
const replaceOpen = `document.getElementById('plan_inicio').value = '';
    document.getElementById('plan_fin').value = '';`;
js = js.replace(regexOpen, replaceOpen);

// Update abrirEditarPlan to calculate dates from duracion_dias
const regexEdit = /document\.getElementById\('plan_dias'\)\.value = plan\.duracion_dias;/;
const replaceEdit = `
    const hoy = new Date();
    const fFin = new Date();
    fFin.setDate(hoy.getDate() + plan.duracion_dias);
    document.getElementById('plan_inicio').value = hoy.toISOString().split('T')[0];
    document.getElementById('plan_fin').value = fFin.toISOString().split('T')[0];
`;
js = js.replace(regexEdit, replaceEdit);

fs.writeFileSync('frontend/js/membresias.js', js, 'utf8');
console.log('JS de planes actualizado para calcular dias automaticamente.');
