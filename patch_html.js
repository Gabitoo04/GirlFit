const fs = require('fs');

const files = [
  { file: 'usuarios.html', id: 'usuarios' },
  { file: 'perfiles.html', id: 'perfiles' },
  { file: 'productos.html', id: 'productos' },
  { file: 'rutinas.html', id: 'rutinas' }
];

files.forEach(f => {
  let content = fs.readFileSync('vistas/' + f.file, 'utf8');
  
  if (!content.includes('id="buscador-')) {
    const searchHtml = `
    <!-- Buscador -->
    <div class="mb-3">
      <div class="input-group" style="max-width: 400px;">
        <span class="input-group-text"><i class="fas fa-search"></i></span>
        <input type="text" class="form-control" id="buscador-${f.id}" placeholder="Buscar..." oninput="filtrarTabla('buscador-${f.id}','tabla-${f.id}')">
      </div>
    </div>
    <div class="table-container">`;
    
    content = content.replace('<div class="table-container">', searchHtml);
    fs.writeFileSync('vistas/' + f.file, content, 'utf8');
    console.log(f.file + ' buscador agregado');
  }
});

// 2. Agregar Bootstrap JS bundle a dashboard.html
let dashHtml = fs.readFileSync('vistas/dashboard.html', 'utf8');
if (!dashHtml.includes('bootstrap.bundle.min.js')) {
  dashHtml = dashHtml.replace('</body>', '  <script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/js/bootstrap.bundle.min.js"></script>\n</body>');
  fs.writeFileSync('vistas/dashboard.html', dashHtml, 'utf8');
  console.log('dashboard.html bundle agregado');
}

// 3. Arreglar colores Chart.js para Dark Mode en dashboard.js
let dashJs = fs.readFileSync('scripts/dashboard.js', 'utf8');
if (!dashJs.includes('const isDark = document.documentElement.classList.contains')) {
  // Replace the config in renderChartIngresos
  dashJs = dashJs.replace(/scales:\s*{\s*y:\s*{[^}]*},\s*x:\s*{[^}]*}\s*}/, `scales: {
          y: {
            beginAtZero: true,
            ticks: { stepSize: 1, font: { weight: 'bold' }, color: document.documentElement.classList.contains('dark-theme') ? '#e0e0e0' : '#666' },
            grid: { color: document.documentElement.classList.contains('dark-theme') ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)' }
          },
          x: {
            ticks: { font: { weight: 'bold' }, color: document.documentElement.classList.contains('dark-theme') ? '#e0e0e0' : '#666' },
            grid: { display: false }
          }
        }`);
  
  // Replace the config in renderChartPerfiles
  dashJs = dashJs.replace(/legend:\s*{\s*position:\s*'bottom',\s*labels:\s*{[^}]*}\s*}/, `legend: {
          position: 'bottom',
          labels: {
            padding: 20,
            usePointStyle: true,
            pointStyleWidth: 12,
            font: { size: 14, weight: 'bold' },
            color: document.documentElement.classList.contains('dark-theme') ? '#e0e0e0' : '#666'
          }
        }`);
  
  fs.writeFileSync('scripts/dashboard.js', dashJs, 'utf8');
  console.log('dashboard.js chart colors updated');
}

// 4. Marcar sidebar activo dinámicamente
let commonJS = fs.readFileSync('scripts/common.js', 'utf8');
if (!commonJS.includes('marcarSidebarActivo')) {
  const sidebarCode = `
// =============================================
// SIDEBAR DINÁMICO
// =============================================
function marcarSidebarActivo() {
  const links = document.querySelectorAll('.sidebar a[href$=".html"]');
  const path = window.location.pathname.split('/').pop() || 'dashboard.html';
  
  links.forEach(link => {
    link.classList.remove('active');
    if (link.getAttribute('href') === path) {
      link.classList.add('active');
    }
  });
}

document.addEventListener('DOMContentLoaded', marcarSidebarActivo);
`;
  commonJS += sidebarCode;
  fs.writeFileSync('scripts/common.js', commonJS, 'utf8');
  console.log('common.js sidebar dinámico agregado');
}
