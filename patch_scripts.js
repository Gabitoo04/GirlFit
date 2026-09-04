const fs = require('fs');

// 1. Modificar common.js
let commonJS = fs.readFileSync('scripts/common.js', 'utf8');

if (!commonJS.includes('function showToast')) {
  const commonAdditions = `
// =============================================
// SISTEMA DE TOASTS (Notificaciones)
// =============================================
function showToast(message, type = 'success') {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.style.cssText = 'position:fixed;top:20px;right:20px;z-index:9999;display:flex;flex-direction:column;gap:10px;';
    document.body.appendChild(container);
  }

  const colors = {
    success: { bg: '#f192b9', icon: 'fa-check-circle', color: '#333' },
    error: { bg: '#dc3545', icon: 'fa-times-circle', color: '#fff' },
    warning: { bg: '#f5d03a', icon: 'fa-exclamation-circle', color: '#333' },
    info: { bg: '#333335', icon: 'fa-info-circle', color: '#fff' }
  };
  const c = colors[type] || colors.info;

  const toast = document.createElement('div');
  toast.style.cssText = \`background:\${c.bg};color:\${c.color};padding:12px 18px;border-radius:10px;font-weight:600;font-size:0.9rem;font-family:'Montserrat',sans-serif;box-shadow:0 4px 15px rgba(0,0,0,0.2);display:flex;align-items:center;gap:10px;min-width:250px;max-width:350px;opacity:0;transform:translateX(50px);transition:all 0.3s ease;\`;
  toast.innerHTML = \`<i class="fas \${c.icon}"></i><span>\${message}</span>\`;

  container.appendChild(toast);

  requestAnimationFrame(() => {
    toast.style.opacity = '1';
    toast.style.transform = 'translateX(0)';
  });

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(50px)';
    setTimeout(() => toast.remove(), 350);
  }, 3500);
}

// =============================================
// FILTRO DE TABLA EN TIEMPO REAL
// =============================================
function filtrarTabla(inputId, tbodyId) {
  const query = document.getElementById(inputId)?.value.toLowerCase() || '';
  const rows = document.querySelectorAll(\`#\${tbodyId} tr\`);
  rows.forEach(row => {
    row.style.display = row.textContent.toLowerCase().includes(query) ? '' : 'none';
  });
}
`;

  commonJS = commonJS.replace('// =============================================\r\n// INICIALIZACIÓN', commonAdditions + '\n// =============================================\r\n// INICIALIZACIÓN');
  commonJS = commonJS.replace('// =============================================\n// INICIALIZACIÓN', commonAdditions + '\n// =============================================\n// INICIALIZACIÓN');
  
  fs.writeFileSync('scripts/common.js', commonJS, 'utf8');
  console.log('common.js actualizado');
}

// 2. Arreglar dashboard.js
let dashboardJS = fs.readFileSync('scripts/dashboard.js', 'utf8');
const searchString = `// Agregar cargarBitacoraReciente al cargar el dashboard
document.addEventListener('DOMContentLoaded', () => {
  if (document.getElementById('tabla-bitacora')) {
    cargarBitacoraReciente();
  }
});`;

if (dashboardJS.includes(searchString)) {
  dashboardJS = dashboardJS.replace(searchString, '');
  fs.writeFileSync('scripts/dashboard.js', dashboardJS, 'utf8');
  console.log('dashboard.js actualizado');
}

// 3. Reemplazar alert() por showToast() en los CRUDs
const cruds = ['usuarios.js', 'perfiles.js', 'productos.js', 'rutinas.js'];
cruds.forEach(file => {
  let content = fs.readFileSync('scripts/' + file, 'utf8');
  
  // Reemplazar la alerta genérica de error
  content = content.replace(/alert\('Error al guardar'\);/g, "showToast('Error al guardar', 'error');");
  content = content.replace(/alert\('Error de conexión'\);/g, "showToast('Error de conexión', 'error');");
  content = content.replace(/alert\('Error al guardar el usuario'\);/g, "showToast('Error al guardar el usuario', 'error');");
  
  // Reemplazar alerts genericos de exito (si hubiera)
  content = content.replace(/alert\('Guardado correctamente'\);/g, "showToast('Guardado correctamente', 'success');");
  
  // Agregar showToast de éxito en la respuesta ok (solo si no lo tiene ya)
  const okSearch = `if (res.ok) {
      bootstrap.Modal.getInstance(document.getElementById('modal`;
      
  const index = content.indexOf(okSearch);
  if(index !== -1 && !content.includes('showToast(')) {
     // Modificar para agregar el toast
     // Esto es mas complejo con regex, usaremos un truco simple
     content = content.replace(/bootstrap\.Modal\.getInstance\((.*)\)\.hide\(\);\s*cargar(.*)\(\);/g, "bootstrap.Modal.getInstance($1).hide();\n      cargar$2();\n      showToast('Operación exitosa', 'success');");
  }

  fs.writeFileSync('scripts/' + file, content, 'utf8');
  console.log(file + ' actualizado');
});
