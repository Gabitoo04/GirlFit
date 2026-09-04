const fs = require('fs');
const files = ['dashboard.html', 'usuarios.html', 'perfiles.html', 'productos.html', 'rutinas.html'];
files.forEach(file => {
  let content = fs.readFileSync('vistas/' + file, 'utf8');
  
  if (content.includes('membresias.html')) {
     console.log(file + ' ya tiene los enlaces.');
     return;
  }
  
  const perfilesRegex = /<a href="perfiles\.html"([^>]*)><i class="fas fa-id-badge me-2"><\/i> Perfiles<\/a>/g;
  
  content = content.replace(perfilesRegex, '<a href="perfiles.html"$1><i class="fas fa-id-badge me-2"></i> Perfiles</a>\n    <a href="membresias.html"><i class="fas fa-id-card me-2"></i> Membresías</a>\n    <a href="pagos.html"><i class="fas fa-money-bill-wave me-2"></i> Pagos</a>');
  
  fs.writeFileSync('vistas/' + file, content, 'utf8');
  console.log(file + ' actualizado con exito');
});
