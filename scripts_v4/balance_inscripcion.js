const fs = require('fs');

let html = fs.readFileSync('frontend/views/inscripcion.html', 'utf8');

// Cerrar col-md-8
if (!html.includes('</div>\n        \n        <!-- Zona Pantalla Dividida (Facial) Oculta por defecto -->')) {
    html = html.replace(
        '<!-- Zona Pantalla Dividida (Facial) Oculta por defecto -->',
        '</div>\n        \n        <!-- Zona Pantalla Dividida (Facial) Oculta por defecto -->'
    );
}

// Cerrar row
if (!html.includes('</div>\n  \n  <!-- Scripts -->')) {
    html = html.replace(
        '<!-- Scripts -->',
        '</div>\n  \n  <!-- Scripts -->'
    );
}

// Ensure face-api is loaded
if (!html.includes('/js/lib/face-api.min.js')) {
    html = html.replace(
        '<!-- Scripts -->',
        '<!-- Scripts -->\n  <script src="/js/lib/face-api.min.js"></script>'
    );
}

fs.writeFileSync('frontend/views/inscripcion.html', html, 'utf8');
console.log('HTML balances fixed.');
