const fs = require('fs');
const path = require('path');

// 1. Update app.js
let appJsPath = 'backend/src/app.js';
let appJs = fs.readFileSync(appJsPath, 'utf8');

if (!appJs.includes("extensions: ['html']")) {
    appJs = appJs.replace(
        /app\.use\(express\.static\(path\.join\(__dirname, '\.\.\/\.\.\/frontend\/views'\)\)\);/,
        "app.use(express.static(path.join(__dirname, '../../frontend/views'), { extensions: ['html'] }));"
    );
    appJs = appJs.replace(
        /res\.redirect\('\/login\.html'\);/g,
        "res.redirect('/login');"
    );
    fs.writeFileSync(appJsPath, appJs, 'utf8');
}

// 2. Update all HTML files in frontend/views
const viewsDir = 'frontend/views';
const files = fs.readdirSync(viewsDir).filter(f => f.endsWith('.html'));

files.forEach(file => {
    const filePath = path.join(viewsDir, file);
    let html = fs.readFileSync(filePath, 'utf8');
    
    // Cambiar enlaces directos (menú lateral)
    html = html.replace(/href="([a-zA-Z0-9_-]+)\.html"/g, 'href="$1"');
    
    fs.writeFileSync(filePath, html, 'utf8');
});

// 3. Update all JS files in frontend/js
const jsDir = 'frontend/js';
const jsFiles = fs.readdirSync(jsDir).filter(f => f.endsWith('.js'));

jsFiles.forEach(file => {
    const filePath = path.join(jsDir, file);
    let js = fs.readFileSync(filePath, 'utf8');
    
    // Cambiar redirecciones window.location.href = "login.html" a "login"
    js = js.replace(/window\.location\.href\s*=\s*['"]([a-zA-Z0-9_-]+)\.html['"]/g, 'window.location.href = "$1"');
    // Cambiar window.location = "login.html"
    js = js.replace(/window\.location\s*=\s*['"]([a-zA-Z0-9_-]+)\.html['"]/g, 'window.location = "$1"');
    
    fs.writeFileSync(filePath, js, 'utf8');
});

console.log('Clean URLs configuradas correctamente en todo el proyecto.');
