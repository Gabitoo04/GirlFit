const fs = require('fs');
const path = require('path');

const cssPath = 'frontend/css/style-dashboard.css';
let css = fs.readFileSync(cssPath, 'utf8');

const forceRules = `
/* REGLAS PARA EVITAR PARPADEO AL CARGAR LA PÁGINA */
html.force-collapsed .sidebar { width: 80px !important; transition: none !important; }
html.force-collapsed .sidebar a { font-size: 0 !important; text-align: center; padding: 15px 0 !important; transition: none !important; }
html.force-collapsed .sidebar a i { font-size: 22px !important; margin-right: 0 !important; margin-left: 0 !important; transition: none !important; }
html.force-collapsed .sidebar .text-uppercase { display: none !important; transition: none !important; }
html.force-collapsed .sidebar .logo-sidebar { max-width: 50px; transition: none !important; }
`;

if (!css.includes('html.force-collapsed')) {
    css += forceRules;
    fs.writeFileSync(cssPath, css, 'utf8');
}

const viewsDir = 'frontend/views';
const files = fs.readdirSync(viewsDir).filter(f => f.endsWith('.html'));

const scriptToInject = `
  <script>
    if (localStorage.getItem('girlfit_sidebar_collapsed') === 'true') {
      document.documentElement.classList.add('force-collapsed');
    }
  </script>
</head>`;

let injectedCount = 0;

files.forEach(file => {
    const filePath = path.join(viewsDir, file);
    let html = fs.readFileSync(filePath, 'utf8');
    
    // Si ya lo tiene, saltamos
    if (html.includes('force-collapsed')) return;

    // Buscamos </head> y lo reemplazamos con el script + </head>
    if (html.includes('</head>')) {
        html = html.replace('</head>', scriptToInject);
        fs.writeFileSync(filePath, html, 'utf8');
        injectedCount++;
    }
});

// Modificar common.js para que también limpie la clase de fuerza si la tiene
let js = fs.readFileSync('frontend/js/common.js', 'utf8');
if (!js.includes("document.documentElement.classList.remove('force-collapsed')")) {
    js = js.replace(
        /sb\.classList\.toggle\('collapsed'\);/,
        "document.documentElement.classList.remove('force-collapsed');\n      sb.classList.toggle('collapsed');"
    );
    fs.writeFileSync('frontend/js/common.js', js, 'utf8');
}

// BUST CACHE AGAIN to be sure
const v = Date.now();
files.forEach(file => {
    const filePath = path.join(viewsDir, file);
    let html = fs.readFileSync(filePath, 'utf8');
    html = html.replace(/\/js\/common\.js(\?v=\d+)?/g, `/js/common.js?v=${v}`);
    html = html.replace(/\/css\/style-dashboard\.css(\?v=\d+)?/g, `/css/style-dashboard.css?v=${v}`);
    fs.writeFileSync(filePath, html, 'utf8');
});

console.log('Injected force-collapsed in ' + injectedCount + ' HTML files.');
