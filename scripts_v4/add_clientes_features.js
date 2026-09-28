const fs = require('fs');

// 1. Añadir conteo de huellas en clienteService.js
let svc = fs.readFileSync('backend/src/services/clienteService.js', 'utf8');

// Reemplazar la obtención de clientes para que cuente huellas también
const countRegex = /const \[counts\] = await pool\.execute\('SELECT cliente_id, COUNT\(\*\) as c FROM patrones_faciales GROUP BY cliente_id'\);\s*const map = \{\};\s*counts\.forEach\(r => map\[r\.cliente_id\] = r\.c\);\s*return clientes\.map\(c => \{\s*const cl = c\.toJSON\(\);\s*cl\.patrones_count = map\[cl\.id\] \|\| 0;\s*return cl;\s*\}\);/;

const newCountLogic = `const [counts] = await pool.execute('SELECT cliente_id, COUNT(*) as c FROM patrones_faciales GROUP BY cliente_id');
    const [countsHuella1] = await pool.execute('SELECT cliente_id, COUNT(*) as c FROM credenciales_huella_clientes GROUP BY cliente_id');
    const [countsHuella2] = await pool.execute('SELECT cliente_id, COUNT(*) as c FROM credenciales_biometricas GROUP BY cliente_id');

    const map = {};
    counts.forEach(r => map[r.cliente_id] = r.c);
    
    const mapHuella = {};
    countsHuella1.forEach(r => mapHuella[r.cliente_id] = r.c);
    countsHuella2.forEach(r => mapHuella[r.cliente_id] = (mapHuella[r.cliente_id] || 0) + r.c);

    return clientes.map(c => {
      const cl = c.toJSON();
      cl.patrones_count = map[cl.id] || 0;
      cl.huella_count = mapHuella[cl.id] || 0;
      return cl;
    });`;

if (svc.includes('SELECT cliente_id, COUNT(*) as c FROM patrones_faciales')) {
    svc = svc.replace(countRegex, newCountLogic);
    fs.writeFileSync('backend/src/services/clienteService.js', svc, 'utf8');
}

// 2. Añadir el buscador a clientes.html
let html = fs.readFileSync('frontend/views/clientes.html', 'utf8');
if (!html.includes('buscador-clientes')) {
    html = html.replace(
        /<div class="table-container">/,
        `<div class="mb-3">
      <div class="input-group" style="max-width: 400px;">
        <span class="input-group-text"><i class="fas fa-search"></i></span>
        <input type="text" class="form-control" id="buscador-clientes" placeholder="Buscar por DNI, Nombre..." oninput="filtrarTabla('buscador-clientes','tabla-clientes')">
      </div>
    </div>
    <div class="table-container">`
    );
    // Bust cache
    const v = Date.now();
    html = html.replace(/\/js\/clientes\.js(\?v=\d+)?/g, `/js/clientes.js?v=${v}`);
    fs.writeFileSync('frontend/views/clientes.html', html, 'utf8');
}

// 3. Actualizar clientes.js para mostrar los íconos correctos
let js = fs.readFileSync('frontend/js/clientes.js', 'utf8');

const oldBadgeLogic = /let badgeFacial = `<span class="badge bg-secondary rounded-pill"><i class="fas fa-times me-1"><\/i> No Registrado<\/span>`;\s*if \(c\.patrones_count > 0\) \{\s*badgeFacial = `<span class="badge rounded-pill" style="background-color: var\(--gf-pink\); color: #333;"><i class="fas fa-check me-1"><\/i> Registrado \(\$\{c\.patrones_count\}\)<\/span>`;\s*\}/;

const newBadgeLogic = `let badgeFacial = \`<span class="badge bg-secondary rounded-pill" title="No Registrado"><i class="fas fa-times"></i> Ninguno</span>\`;
            
            let badges = [];
            if (c.patrones_count > 0) {
                badges.push(\`<span class="badge rounded-pill" style="background-color: var(--gf-pink); color: #333;" title="Facial Registrado"><i class="fas fa-camera"></i> Facial</span>\`);
            }
            if (c.huella_count > 0) {
                badges.push(\`<span class="badge rounded-pill" style="background-color: #6f42c1; color: white;" title="Huella Registrada"><i class="fas fa-fingerprint"></i> Huella</span>\`);
            }
            
            if (badges.length > 0) {
                badgeFacial = badges.join(' ');
            }`;

if (js.includes('No Registrado</span>`')) {
    js = js.replace(oldBadgeLogic, newBadgeLogic);
    fs.writeFileSync('frontend/js/clientes.js', js, 'utf8');
}

console.log('Cliente search and icons added.');
