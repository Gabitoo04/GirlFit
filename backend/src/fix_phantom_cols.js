const fs = require('fs');
let html = fs.readFileSync('frontend/views/rutinas.html', 'utf8');

// 1. Remove the opening <div class="col-lg-8"> and its parent <div class="row">
const regexOpen = /<div class="row">\s*<div class="col-lg-8">/;
if(regexOpen.test(html)) {
    html = html.replace(regexOpen, '');
}

// 2. Remove the empty col-lg-4 and the closing divs
// Right now the HTML looks like:
//       </div>
//         <div class="col-lg-4">
//         </div>
//       </div>
//   </div>
// Let's just use string replace for the specific block.
const regexClose = /<\/div>\s*<div class="col-lg-4">\s*<\/div>\s*<\/div>/;
if(regexClose.test(html)) {
    html = html.replace(regexClose, '');
}

fs.writeFileSync('frontend/views/rutinas.html', html, 'utf8');
console.log('Corregido el contenedor col-lg-8 fantasma!');

