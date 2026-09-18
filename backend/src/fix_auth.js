const fs = require('fs');

// 1. Agregar auth.js a dashboard.html
let dash = fs.readFileSync('frontend/views/dashboard.html', 'utf8');
if (!dash.includes('/js/auth.js')) {
    dash = dash.replace('<script src="/js/dashboard.js"></script>', '<script src="/js/auth.js"></script>\n  <script src="/js/dashboard.js"></script>');
    fs.writeFileSync('frontend/views/dashboard.html', dash, 'utf8');
    console.log('Agregado auth.js a dashboard.html');
}

// 2. Arreglar mojibake en auth.js
let auth = fs.readFileSync('frontend/js/auth.js', 'utf8');
auth = auth.replace(/biometra/g, 'biometría');
auth = auth.replace(/biomǸtrico/g, 'biométrico');
auth = auth.replace(/biomtrico/g, 'biométrico');
auth = auth.replace(/Librera/g, 'Librería');
auth = auth.replace(/Contrasea/g, 'Contraseña');
auth = auth.replace(/Contrasea/g, 'Contraseña');
auth = auth.replace(/Librera/g, 'Librería');
auth = auth.replace(/biometra/g, 'biometría');
fs.writeFileSync('frontend/js/auth.js', auth, 'utf8');
console.log('Mojibake arreglado en auth.js');

