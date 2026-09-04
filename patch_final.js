const fs = require('fs');

// 1. Agregar estilos del skeleton a style-dashboard.css
let css = fs.readFileSync('estilos/style-dashboard.css', 'utf8');
if (!css.includes('.skeleton')) {
  css += `
/* =========================================
   SKELETON LOADING
   ========================================= */
.skeleton {
  background-color: #e2e5e7;
  background-image: linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,0.6), rgba(255,255,255,0));
  background-size: 200px 100%;
  background-repeat: no-repeat;
  background-position: left -200px top 0;
  animation: shimmer 1.5s infinite ease-in-out;
  border-radius: 6px;
  color: transparent !important;
  display: inline-block;
}
body.dark-theme .skeleton {
  background-color: #333;
  background-image: linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,0.05), rgba(255,255,255,0));
}
@keyframes shimmer {
  100% { background-position: right 200px top 0; }
}
`;
  fs.writeFileSync('estilos/style-dashboard.css', css, 'utf8');
  console.log('Skeleton CSS agregado');
}

// 2. Modificar dashboard.html para usar skeletons
let dashHtml = fs.readFileSync('vistas/dashboard.html', 'utf8');
if (!dashHtml.includes('skeleton')) {
  dashHtml = dashHtml.replace('id="stat-usuarios">0</h3>', 'id="stat-usuarios" class="skeleton" style="min-width: 60px;">0</h3>');
  dashHtml = dashHtml.replace('id="stat-ingresos">S/. 0.00</h3>', 'id="stat-ingresos" class="skeleton" style="min-width: 120px;">0.00</h3>');
  dashHtml = dashHtml.replace('id="stat-perfiles">0</h3>', 'id="stat-perfiles" class="skeleton" style="min-width: 60px;">0</h3>');
  dashHtml = dashHtml.replace('id="stat-productos">0</h3>', 'id="stat-productos" class="skeleton" style="min-width: 60px;">0</h3>');
  fs.writeFileSync('vistas/dashboard.html', dashHtml, 'utf8');
  console.log('Skeletons HTML agregados al dashboard');
}

// 3. Modificar dashboard.js para quitar skeletons cuando cargan
let dashJs = fs.readFileSync('scripts/dashboard.js', 'utf8');
if (!dashJs.includes("classList.remove('skeleton')")) {
  const removeSkeletonsCode = `
      // Actualizar tarjetas con datos reales y quitar skeleton
      ['stat-usuarios', 'stat-ingresos', 'stat-perfiles', 'stat-productos'].forEach(id => {
        const el = document.getElementById(id);
        if(el) el.classList.remove('skeleton');
      });
      document.getElementById('stat-usuarios').textContent = stats.usuariosActivos;
`;
  dashJs = dashJs.replace("document.getElementById('stat-usuarios').textContent = stats.usuariosActivos;", removeSkeletonsCode);
  
  // Arreglar el formato del ingreso para que diga S/. 
  dashJs = dashJs.replace("document.getElementById('stat-ingresos').textContent = stats.ingresosHoy;", "document.getElementById('stat-ingresos').textContent = 'S/. ' + Number(stats.ingresosHoy).toFixed(2);");
  
  fs.writeFileSync('scripts/dashboard.js', dashJs, 'utf8');
  console.log('Skeletons JS logic agregada');
}

// 4. Inyectar favicon en todos los HTMLs
const htmlFiles = ['login.html', 'registro.html', 'recuperar.html', 'dashboard.html', 'usuarios.html', 'perfiles.html', 'productos.html', 'rutinas.html'];
htmlFiles.forEach(file => {
  let content = fs.readFileSync('vistas/' + file, 'utf8');
  if (!content.includes('favicon.png')) {
    content = content.replace('<head>', '<head>\n  <link rel="icon" href="imagenes/favicon.png" type="image/png">');
    fs.writeFileSync('vistas/' + file, content, 'utf8');
    console.log(file + ' favicon inyectado');
  }
});
