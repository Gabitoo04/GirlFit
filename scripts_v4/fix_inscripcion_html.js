const fs = require('fs');

let html = fs.readFileSync('frontend/views/inscripcion.html', 'utf8');

// 1. Agregar el script face-api.min.js si no existe
if (!html.includes('face-api.min.js')) {
    html = html.replace(
        /<script src="\.\.\/js\/inscripcion\.js/i,
        '<script src="/js/lib/face-api.min.js"></script>\n  <script src="../js/inscripcion.js'
    );
}

// 2. Envolver el form y la zona de biometría en un <div class="row" id="row-principal">
// Buscamos: <div class="card shadow-sm border-0">
// Y lo reemplazamos por: <div class="row"><div class="col-md-8 mx-auto" id="zona-formulario"><div class="card shadow-sm border-0">
if (!html.includes('id="zona-formulario"')) {
    html = html.replace(
        '<div class="card shadow-sm border-0">',
        '<div class="row w-100 m-0">\n      <div class="col-md-8 mx-auto" id="zona-formulario">\n        <div class="card shadow-sm border-0">'
    );

    // Tenemos que cerrar los divs extras al final de zona-biometria
    // Busquemos el último cierre de zona-biometria:
    // </div>
    // </div>
    // </div>
    // </div>
    // Y le agregamos un </div> extra para cerrar el .row
    html = html.replace(
        /<\/div>\s*<\/div>\s*<\/div>\s*<\/div>\s*<\/div>\s*<!-- Scripts -->/,
        '</div>\n            </div>\n        </div>\n    </div>\n    </div>\n    </div>\n\n  <!-- Scripts -->'
    );
}

const v = Date.now();
html = html.replace(/\/js\/inscripcion\.js(\?v=\d+)?/g, `/js/inscripcion.js?v=${v}`);

fs.writeFileSync('frontend/views/inscripcion.html', html, 'utf8');
console.log('inscripcion.html parcheado: IDs de zona y script de face-api añadidos.');
