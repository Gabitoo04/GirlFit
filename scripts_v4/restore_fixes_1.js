const fs = require('fs');

let c = fs.readFileSync('frontend/views/gestion_tienda.html', 'utf8');
c = c.replace(/href="([^"]+)\.html"/g, 'href="$1"');
c = c.replace(/btn-gf-pink/g, 'btn-gym');
fs.writeFileSync('frontend/views/gestion_tienda.html', c, 'utf8');
console.log('gestion_tienda.html restored and fixed');

let auth = fs.readFileSync('frontend/js/auth.js', 'utf8');
auth = auth.replace(/\/dashboard\.html/g, '/dashboard');
fs.writeFileSync('frontend/js/auth.js', auth, 'utf8');
console.log('auth.js restored and fixed');
