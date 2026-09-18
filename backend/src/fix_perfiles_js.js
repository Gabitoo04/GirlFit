const fs = require('fs');
let js = fs.readFileSync('frontend/js/perfiles.js', 'utf8');

js = js.replace(
  "mods = ['Dashboard','Usuarios','Perfiles','Membresias','Pagos','Productos','Rutinas'];",
  "mods = ['Dashboard','Usuarios','Perfiles','Membresías','Pagos','Productos','Rutinas','Gestión de Tienda','Historial Ventas','Configuración'];"
);

fs.writeFileSync('frontend/js/perfiles.js', js, 'utf8');
console.log('JS de perfiles actualizado para incluir los nuevos modulos en Admin.');

