const fs = require('fs');

let js = fs.readFileSync('frontend/js/common.js', 'utf8');

const scrollLogic = `
// =============================================
// SIDEBAR SCROLL PERSISTENCE
// =============================================
document.addEventListener('DOMContentLoaded', () => {
  const sidebar = document.querySelector('.sidebar');
  if (sidebar) {
    // 1. Restaurar scroll al cargar
    const savedScroll = sessionStorage.getItem('sidebarScrollTop');
    if (savedScroll) {
      sidebar.scrollTop = parseInt(savedScroll, 10);
    }

    // 2. Guardar scroll al desplazarse (throttled) o al salir de la página
    sidebar.addEventListener('scroll', () => {
      sessionStorage.setItem('sidebarScrollTop', sidebar.scrollTop);
    });
  }
});
`;

if(!js.includes('SIDEBAR SCROLL PERSISTENCE')) {
    js += '\n' + scrollLogic;
    fs.writeFileSync('frontend/js/common.js', js, 'utf8');
    console.log('Script de persistencia de scroll agregado a common.js');
}

