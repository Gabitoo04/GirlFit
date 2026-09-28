const fs = require('fs');

// 1. Update clientes.html
let html = fs.readFileSync('frontend/views/clientes.html', 'utf8');
if (html.includes('<th>Registro Facial o Huella</th>')) {
    html = html.replace(
        /<th>Registro Facial o Huella<\/th>/,
        '<th class="text-center"><i class="fas fa-camera"></i> Facial</th>\n              <th class="text-center"><i class="fas fa-fingerprint"></i> Huella</th>'
    );
    // Bust cache
    const v = Date.now();
    html = html.replace(/\/js\/clientes\.js(\?v=\d+)?/g, `/js/clientes.js?v=${v}`);
    fs.writeFileSync('frontend/views/clientes.html', html, 'utf8');
}

// 2. Update clientes.js
let js = fs.readFileSync('frontend/js/clientes.js', 'utf8');

const oldBadgeLogic = /let badgeFacial = `.*?`;\s*let badges = \[\];\s*if \(c\.patrones_count > 0\) \{\s*badges\.push\(.*?\);\s*\}\s*if \(c\.huella_count > 0\) \{\s*badges\.push\(.*?\);\s*\}\s*if \(badges\.length > 0\) \{\s*badgeFacial = badges\.join\(' '\);\s*\}/s;

const newBadgeLogic = `let badgeFacial = c.patrones_count > 0 
                ? \`<span class="badge rounded-pill" style="background-color: var(--gf-pink); color: #333;" title="Facial Registrado"><i class="fas fa-camera"></i> Registrado (\${c.patrones_count})</span>\`
                : \`<span class="badge bg-secondary rounded-pill"><i class="fas fa-times"></i> No</span>\`;
            
            let badgeHuella = c.huella_count > 0
                ? \`<span class="badge rounded-pill" style="background-color: #6f42c1; color: white;" title="Huella Registrada"><i class="fas fa-fingerprint"></i> Registrado</span>\`
                : \`<span class="badge bg-secondary rounded-pill"><i class="fas fa-times"></i> No</span>\`;`;

// Reemplazar la lógia de badge
if (oldBadgeLogic.test(js)) {
    js = js.replace(oldBadgeLogic, newBadgeLogic);
    
    // Ahora reemplazar en la celda HTML
    js = js.replace(
        /<td>\$\{badgeFacial\}<\/td>/,
        '<td class="text-center">${badgeFacial}</td>\n                  <td class="text-center">${badgeHuella}</td>'
    );
    fs.writeFileSync('frontend/js/clientes.js', js, 'utf8');
} else {
    console.log('No se pudo encontrar el bloque regex de badges antiguos en clientes.js');
}

console.log('Cabeceras separadas y contador de patrones restaurado.');
