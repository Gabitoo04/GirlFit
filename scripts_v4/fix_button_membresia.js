const fs = require('fs');
let html = fs.readFileSync('frontend/views/membresias.html', 'utf8');

// The button has "Nueva Membresa" (might be encoded). I'll use regex.
html = html.replace(/onclick="abrirCrearPlan\(\)"([^>]*>\s*<i[^>]*>\s*<\/i>\s*Nueva Membres[íi]a)/g, 'onclick="abrirModalCrearMembresia()"$1');

fs.writeFileSync('frontend/views/membresias.html', html, 'utf8');
console.log('Boton arreglado en membresias.html');
