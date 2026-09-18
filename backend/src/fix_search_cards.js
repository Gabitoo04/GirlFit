const fs = require('fs');

// 1. Fix the HTML search input
let html = fs.readFileSync('frontend/views/rutinas.html', 'utf8');
const searchRegex = /oninput="filtrarTabla\('buscador-rutinas','tabla-rutinas'\)"/;
if(searchRegex.test(html)) {
    html = html.replace(searchRegex, 'oninput="filtrarTarjetas(\\\'buscador-rutinas\\\', \\\'grid-rutinas\\\')"');
    fs.writeFileSync('frontend/views/rutinas.html', html, 'utf8');
}

// 2. Add the JS function to common.js
let commonJs = fs.readFileSync('frontend/js/common.js', 'utf8');
const newFunc = `
function filtrarTarjetas(inputId, containerId) {
  const query = document.getElementById(inputId)?.value.toLowerCase() || '';
  // Selecciona las tarjetas (col-md-6 o similar que contengan la clase card)
  const cards = document.querySelectorAll(\`#\${containerId} > div.col-md-6, #\${containerId} > div.col-12\`);
  cards.forEach(card => {
    // Si la tarjeta dice "Cargando rutinas..." no la filtramos, aunque en teoria desaparece al cargar
    if(card.textContent.toLowerCase().includes('cargando')) return;
    card.style.display = card.textContent.toLowerCase().includes(query) ? '' : 'none';
  });
}
`;

if(!commonJs.includes('filtrarTarjetas')) {
    commonJs += newFunc;
    fs.writeFileSync('frontend/js/common.js', commonJs, 'utf8');
}

