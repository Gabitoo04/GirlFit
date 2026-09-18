const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '../../frontend/views');

const confHtml = fs.readFileSync(path.join(ROOT, 'configuracion.html'), 'utf8');
const sidebarMatch = confHtml.match(/<div class="sidebar">[\s\S]*?<\/div>\s*<\/div>/);
let multiSidebar = sidebarMatch[0];

multiSidebar = multiSidebar.replace(/class="active"/g, 'class=""');

const filesToUpdate = ['dashboard.html', 'rutinas.html', 'historial_ventas.html', 'gestion_tienda.html', 'membresias.html', 'pagos.html', 'perfiles.html', 'productos.html', 'usuarios.html'];

for (const file of filesToUpdate) {
    const filePath = path.join(ROOT, file);
    if (!fs.existsSync(filePath)) continue;
    
    let html = fs.readFileSync(filePath, 'utf8');
    
    let fileSidebar = multiSidebar.replace(
        new RegExp(`<a href="${file}" class="">`), 
        `<a href="${file}" class="active">`
    );
    
    html = html.replace(/<div class="sidebar">[\s\S]*?<\/div>\s*<\/div>/, fileSidebar);
    fs.writeFileSync(filePath, html, 'utf8');
    console.log('✅ Updated sidebar in ' + file);
}

