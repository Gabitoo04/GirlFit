const fs = require('fs');

let js = fs.readFileSync('frontend/js/inscripcion.js', 'utf8');

const regex = /\/\/ ====== PRECIOS AUTOMÁTICOS ======/;

const fetchPlanesLogic = `// ====== CARGAR PLANES DINÁMICAMENTE ======
async function cargarMembresiasCatalogo() {
    try {
        const res = await fetch('/api/catalogo');
        if (!res.ok) return;
        const planes = await res.json();
        
        const select = document.getElementById('membresia_tipo');
        if (!select) return;
        
        // Mantener la primera opción
        select.innerHTML = '<option value="">Selecciona un plan...</option>';
        
        planes.filter(p => p.estado === 'Activo').forEach(plan => {
            const opt = document.createElement('option');
            opt.value = plan.nombre; // Usamos el nombre como identificador que espera el backend
            opt.setAttribute('data-precio', parseFloat(plan.precio).toFixed(2));
            opt.textContent = \`\${plan.nombre} (S/. \${parseFloat(plan.precio).toFixed(2)})\`;
            select.appendChild(opt);
        });
    } catch (e) {
        console.error('Error cargando catálogo de planes:', e);
    }
}

// ====== PRECIOS AUTOMÁTICOS ======`;

if (js.includes('// ====== PRECIOS AUTOMÁTICOS ======')) {
    js = js.replace(regex, fetchPlanesLogic);
    
    // Llamar cargarMembresiasCatalogo() al cargar el DOM
    const domLoadedRegex = /document\.addEventListener\('DOMContentLoaded', \(\) => \{/;
    js = js.replace(domLoadedRegex, "document.addEventListener('DOMContentLoaded', () => {\n    cargarMembresiasCatalogo();\n");
    
    fs.writeFileSync('frontend/js/inscripcion.js', js, 'utf8');
    console.log('Catálogo dinámico de membresías agregado a inscripcion.js');
}

// Actualizar caché de inscripcion.html
let html = fs.readFileSync('frontend/views/inscripcion.html', 'utf8');
const v = Date.now();
html = html.replace(/\/js\/inscripcion\.js(\?v=\d+)?/g, `/js/inscripcion.js?v=${v}`);
fs.writeFileSync('frontend/views/inscripcion.html', html, 'utf8');

