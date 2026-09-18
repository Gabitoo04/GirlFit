const fs = require('fs');

// 1. dashboard.html
let dash = fs.readFileSync('frontend/views/dashboard.html', 'utf8');
dash = dash.replace('<link rel="stylesheet" href="css/style.css">', '<link rel="stylesheet" href="/css/style-common.css">\n  <link rel="stylesheet" href="/css/style-dashboard.css">');
dash = dash.replace('<img src="img/logo.png"', '<img src="/img/logo.png"');
dash = dash.replace('<script src="js/main.js"></script>', '<script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/js/bootstrap.bundle.min.js"></script>\n  <script src="/js/common.js"></script>\n  <script src="/js/dashboard.js"></script>');
dash = dash.replace(/href="img\//g, 'href="/img/');
fs.writeFileSync('frontend/views/dashboard.html', dash, 'utf8');

// 2. login.html
let login = fs.readFileSync('frontend/views/login.html', 'utf8');
login = login.replace(/href="estilos\//g, 'href="/css/');
login = login.replace(/src="scripts\//g, 'src="/js/');
login = login.replace(/src="imagenes\//g, 'src="/img/');
login = login.replace(/href="imagenes\//g, 'href="/img/');
fs.writeFileSync('frontend/views/login.html', login, 'utf8');

// 3. recuperar.html
let rec = fs.readFileSync('frontend/views/recuperar.html', 'utf8');
rec = rec.replace(/href="estilos\//g, 'href="/css/');
rec = rec.replace(/src="scripts\//g, 'src="/js/');
rec = rec.replace(/src="imagenes\//g, 'src="/img/');
rec = rec.replace(/href="imagenes\//g, 'href="/img/');
fs.writeFileSync('frontend/views/recuperar.html', rec, 'utf8');

console.log('✅ Rutas CSS/JS/IMG arregladas en dashboard, login, recuperar');

