const fs = require('fs');
let js = fs.readFileSync('frontend/js/membresias.js', 'utf8');

const regexEdit = /const hoy = new Date\(\);\s*const fFin = new Date\(\);\s*fFin\.setDate\(hoy\.getDate\(\) \+ plan\.duracion_dias\);\s*document\.getElementById\('plan_inicio'\)\.value = hoy\.toISOString\(\)\.split\('T'\)\[0\];\s*document\.getElementById\('plan_fin'\)\.value = fFin\.toISOString\(\)\.split\('T'\)\[0\];/;

const replaceEdit = `
    const planDias = plan.duracion_dias || 30;
    const selectMeses = document.getElementById('plan_meses');
    if (selectMeses) {
      const options = Array.from(selectMeses.options).map(o => parseInt(o.value));
      const closest = options.reduce((prev, curr) => Math.abs(curr - planDias) < Math.abs(prev - planDias) ? curr : prev);
      selectMeses.value = closest;
    }`;

if(regexEdit.test(js)) {
  js = js.replace(regexEdit, replaceEdit);
  console.log("JS Edit Fix done");
} else {
  console.log("Still failed to find Edit in JS");
}

fs.writeFileSync('frontend/js/membresias.js', js, 'utf8');
