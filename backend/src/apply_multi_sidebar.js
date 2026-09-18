const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '../../frontend/views');

// Obtener el menú multicategoría prístino
const confHtml = fs.readFileSync(path.join(ROOT, 'configuracion.html'), 'utf8');
const sidebarMatch = confHtml.match(/<div class="sidebar">[\s\S]*?<\/div>\s*<\/div>/);
if (!sidebarMatch) {
    console.error("No se encontró el sidebar en configuracion.html");
    process.exit(1);
}
let multiSidebar = sidebarMatch[0];

// Quitar active por defecto
multiSidebar = multiSidebar.replace('class="active"', 'class=""');
// Quitar otro active si hay (en configuracion a veces está en otro lado)
multiSidebar = multiSidebar.replace(/class="active"/g, 'class=""');

const filesToUpdate = ['membresias.html', 'pagos.html', 'perfiles.html', 'productos.html', 'usuarios.html'];

for (const file of filesToUpdate) {
    const filePath = path.join(ROOT, file);
    if (!fs.existsSync(filePath)) continue;
    
    let html = fs.readFileSync(filePath, 'utf8');
    
    // Generar el sidebar específico para este archivo
    let fileSidebar = multiSidebar.replace(
        new RegExp(`<a href="${file}" class="">`), 
        `<a href="${file}" class="active">`
    );
    
    // Reemplazar el viejo
    html = html.replace(/<div class="sidebar">[\s\S]*?<\/div>\s*<\/div>/, fileSidebar);
    
    fs.writeFileSync(filePath, html, 'utf8');
    console.log(`✅ Updated sidebar in ${file}`);
}

