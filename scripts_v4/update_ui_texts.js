const fs = require('fs');
let html = fs.readFileSync('frontend/views/membresias.html', 'utf8');

// Update UI texts to reflect the new Membresias catalog
html = html.replace(/Gestor de Planes/g, 'Gestor de Membresías (Catálogo)');
html = html.replace(/Gestión de Planes/g, 'Catálogo de Membresías');
html = html.replace(/abrirGestorPlanes/g, 'abrirGestorPlanes'); // Keep function name internal
html = html.replace(/Nuevo Plan/g, 'Nueva Membresía (Catálogo)');
html = html.replace(/Editar Plan/g, 'Editar Membresía (Catálogo)');
html = html.replace(/Planes de Membresía/g, 'Membresías Disponibles');
html = html.replace(/El plan se guardó/g, 'La membresía se guardó');
html = html.replace(/Plan_/g, 'Membresia_'); // Careful here, skipping internal JS stuff

fs.writeFileSync('frontend/views/membresias.html', html, 'utf8');

// Also update frontend/js/membresias.js alerts
let js = fs.readFileSync('frontend/js/membresias.js', 'utf8');
js = js.replace(/Plan actualizado/g, 'Membresía del catálogo actualizada');
js = js.replace(/Plan eliminado/g, 'Membresía del catálogo eliminada');
js = js.replace(/Crear Nuevo Plan/g, 'Crear Nueva Membresía (Catálogo)');
js = js.replace(/Editar Plan/g, 'Editar Membresía (Catálogo)');

fs.writeFileSync('frontend/js/membresias.js', js, 'utf8');
console.log('UI texts updated from Plan to Membresia.');
