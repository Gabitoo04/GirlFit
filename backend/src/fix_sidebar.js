const fs = require('fs');
const path = require('path');

// 1. Obtener el sidebar de productos.html
const prodHtml = fs.readFileSync(path.join(__dirname, '../../frontend/views/productos.html'), 'utf8');

// Extraer usando expresiones regulares seguras
// El sidebar estándar va desde <div class="sidebar"> hasta el </div> antes de <div class="content">
const sidebarMatch = prodHtml.match(/<div class="sidebar">[\s\S]*?<\/div>\s*<\/div>/);
if (!sidebarMatch) {
    console.error("No se encontró el sidebar en productos.html");
    process.exit(1);
}

let flatSidebar = sidebarMatch[0];

// 2. Modificar el active state para que apunte a rutinas
flatSidebar = flatSidebar.replace('class="active"', ''); // quita de productos
flatSidebar = flatSidebar.replace('<a href="rutinas.html">', '<a href="rutinas.html" class="active">');

// 3. Leer rutinas.html
const rutinasPath = path.join(__dirname, '../../frontend/views/rutinas.html');
let rutinasHtml = fs.readFileSync(rutinasPath, 'utf8');

// Eliminar el sidebar complejo de rutinas (todo desde <div class="sidebar"> hasta justo antes de <div class="content">)
rutinasHtml = rutinasHtml.replace(/<div class="sidebar">[\s\S]*?<\/div>\s*<\/div>\s*\\n/, flatSidebar + '\n');
rutinasHtml = rutinasHtml.replace(/<div class="sidebar">[\s\S]*?<\/div>\s*<\/div>/, flatSidebar);

// También eliminar el '\n' literal si quedó suelto por ahí
rutinasHtml = rutinasHtml.replace(/\\n\s*<!-- Contenido de Rutinas -->/, '<!-- Contenido de Rutinas -->');
rutinasHtml = rutinasHtml.replace(/\\n\s*<div class="content">/, '<div class="content">');

// Guardar
fs.writeFileSync(rutinasPath, rutinasHtml, 'utf8');
console.log('Sidebar de rutinas.html restaurado a la versión plana!');

