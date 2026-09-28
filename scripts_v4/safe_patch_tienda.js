const fs = require('fs');

let c = fs.readFileSync('frontend/views/gestion_tienda.html', 'utf8');

// 1. Clean URLs
c = c.replace(/href="([^"]+)\.html"/g, 'href="$1"');

// 2. Fix pink button class
c = c.replace(/btn-gf-pink/g, 'btn-gym');

// 3. Add Actividad to sidebar if missing
if (!c.includes('href="actividad"')) {
    c = c.replace(
        '<a href="dashboard" class=""><i class="fas fa-tachometer-alt me-2"></i> Dashboard</a>',
        '<a href="dashboard" class=""><i class="fas fa-tachometer-alt me-2"></i> Dashboard</a>\n      <a href="actividad" class=""><i class="fas fa-list-alt me-2"></i> Actividad</a>'
    );
}

fs.writeFileSync('frontend/views/gestion_tienda.html', c, 'utf8');
console.log('gestion_tienda.html restored and safely patched via Node!');
