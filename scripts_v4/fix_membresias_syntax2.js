const fs = require('fs');
let c = fs.readFileSync('frontend/js/membresias.js', 'utf8');

c = c.replace(/};\s*const m = meses\[tipo\] \|\| 1;\s*const fechaInicio = new Date\(inicio\);\s*fechaInicio\.setMonth\(fechaInicio\.getMonth\(\) \+ m\);\s*vencInput\.value = fechaInicio\.toISOString\(\)\.split\('T'\)\[0\];\s*};/g, '}');

fs.writeFileSync('frontend/js/membresias.js', c, 'utf8');
console.log('Fixed syntax error via regex in membresias.js');
