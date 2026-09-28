const fs = require('fs');

let js = fs.readFileSync('frontend/js/common.js', 'utf8');

// 1. Quitar el salvoconducto de la barra lateral
js = js.replace(
    /if \(href === "#" \|\| href\.includes\("dashboard"\)\) \{\s*link\.style\.display = "block";\s*return;\s*\}/,
    'if (href === "#") { link.style.display = "block"; return; }'
);

// 2. Corregir redirección cuando está en login
const loginRedirectTarget = `
      if (data.loggedIn && isLoginPage) {
        if (data.user.perfil === 'Admin') {
           window.location.href = "dashboard";
        } else if (data.user.opciones && data.user.opciones.length > 0) {
           window.location.href = data.user.opciones[0];
        } else {
           // Fallback
           window.location.href = "dashboard";
        }
        return;
      }
`;
js = js.replace(
    /if \(data\.loggedIn && isLoginPage\) \{\s*window\.location\.href = "dashboard";\s*return;\s*\}/,
    loginRedirectTarget.trim()
);

// 3. Corregir redirección cuando no tiene acceso a la página actual
const securityRedirectTarget = `
        // Skip verification for root, login, etc
        if (!isLoginPage && perfil !== 'admin') {
          // If current page is not in allowed list
          const pageAllowed = data.user.opciones.some(ruta => currentPage.includes(ruta));
          if (!pageAllowed) {
             // Expulsar si no tiene permiso a esta pagina y redirigir al primero permitido
             if (data.user.opciones && data.user.opciones.length > 0) {
                 window.location.href = data.user.opciones[0];
             } else {
                 // Si no tiene ningun modulo permitido
                 window.location.href = "login";
             }
             return;
          }
        }
`;
// We match:
//        // Skip verification for root, login, etc
//        if (!isLoginPage && perfil !== 'admin') {
//          // If current page is not in allowed list
//          const pageAllowed = data.user.opciones.some(ruta => currentPage.includes(ruta));
//          if (!pageAllowed && !currentPage.includes('dashboard')) {
//             // Expulsar si no tiene permiso a esta pagina y no es el dashboard
//             window.location.href = "dashboard";
//             return;
//          }
//        }
const securityRegex = /\/\/ Skip verification for root, login, etc[\s\S]*?return;\s*\}\s*\}/;
js = js.replace(securityRegex, securityRedirectTarget.trim());

// Añadir v query param to bust cache
const v = Date.now();
js = js.replace(/v=\d+/g, `v=${v}`);

fs.writeFileSync('frontend/js/common.js', js, 'utf8');
console.log('common.js actualizado para fallback dinámico');
