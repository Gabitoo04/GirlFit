const fs = require('fs');

let js = fs.readFileSync('frontend/js/common.js', 'utf8');

// Eliminar el applyScroll y sus llamadas
js = js.replace(/const applyScroll[\s\S]*?applyScroll\(\);\s*\/\/\s*requestAnimationFrame\(applyScroll\);/, '');

fs.writeFileSync('frontend/js/common.js', js, 'utf8');

console.log('common.js limpiado de applyScroll.');
