// =============================================
// GIRL FIT - Menú lateral (único para todas las pantallas)
// =============================================
// Cada vista solo tiene <div class="sidebar"></div> seguido de este script: el menú se dibuja de inmediato
// (antes de que se pinte el resto de la página). common.js oculta luego los módulos que el perfil no tiene
// (permisos de la BD: perfiles → perfil_opciones → opciones) y los subtítulos que quedan vacíos.
(function () {
  const GRUPOS = [
    [null, [['dashboard', 'fa-tachometer-alt', 'Dashboard']]],
    ['Clientas', [
      ['inscripcion', 'fa-file-signature', 'Inscripción'], ['clientes', 'fa-user-friends', 'Clientes'],
      ['membresias', 'fa-id-card', 'Membresías'], ['asistencia_live', 'fa-camera', 'Asistencia Facial'],
      ['asistencias', 'fa-clipboard-check', 'Asistencias'], ['rutinas', 'fa-dumbbell', 'Rutinas']]],
    ['Ventas y Caja', [
      ['pagos', 'fa-money-bill-wave', 'Pagos'], ['productos', 'fa-box', 'Productos'],
      ['historial_ventas', 'fa-receipt', 'Historial Ventas'], ['caja', 'fa-cash-register', 'Cierre de Caja']]],
    ['Página Web', [
      ['carrusel', 'fa-photo-film', 'Carrusel del inicio'],
      ['gestion_tienda', 'fa-store', 'Gestión de Tienda'], ['sedes', 'fa-map-marker-alt', 'Sedes'],
      ['entrenadoras', 'fa-user-tie', 'Entrenadoras'], ['espacios', 'fa-images', 'Espacios']]],
    ['Control', [['reportes', 'fa-chart-line', 'Reportes'], ['auditoria', 'fa-shield-alt', 'Auditoría'], ['reclamaciones', 'fa-book', 'Libro de Reclamaciones']]],
    ['Sistema', [['usuarios', 'fa-users', 'Usuarios'], ['perfiles', 'fa-id-badge', 'Perfiles'], ['configuracion', 'fa-cog', 'Configuración']]]
  ];

  const sidebar = document.querySelector('.sidebar');
  if (!sidebar) return;
  const actual = (location.pathname.split('/').pop() || 'dashboard').replace(/\.html$/, '').toLowerCase();

  let html = `
    <a href="dashboard" class="logo-link" style="display:block; text-align:center;"><img src="/img/logo.png" alt="Logo GIRL FIT" class="logo-sidebar"></a>
    <a href="/paginaweb/pages/index.html" target="_blank" class="text-info fw-bold mb-2"><i class="fas fa-globe me-2"></i> Ver Web</a>`;
  // Módulos permitidos recordados en la pestaña (common.js los guarda al validar la sesión): el menú se arma
  // ya filtrado y no "salta" al cambiar de módulo. Sin datos (primera carga) se dibuja completo y common.js filtra.
  let permitidos = null;
  try { const s = JSON.parse(sessionStorage.getItem('girlfit_sesion_menu') || 'null'); permitidos = s && Array.isArray(s.opciones) ? s.opciones : null; } catch (e) { permitidos = null; }
  for (const [titulo, todos] of GRUPOS) {
    const modulos = permitidos ? todos.filter(([ruta]) => permitidos.includes(ruta)) : todos;
    if (!modulos.length) continue;
    if (titulo) html += `<div class="mt-4 mb-2 ms-4 text-uppercase text-light" style="font-size: 0.70rem; font-weight: 700; letter-spacing: 0.8px;">${titulo}</div>`;
    for (const [ruta, icono, texto] of modulos) {
      html += `<a href="${ruta}" class="${ruta === actual ? 'active' : ''}"><i class="fas ${icono} me-2"></i> ${texto}</a>`;
    }
  }
  html += '<a href="#" class="cerrar-sesion" data-on-click="handleLogout" data-prevenir><i class="fas fa-sign-out-alt me-2"></i> Cerrar Sesión</a>';
  // Modo del menú (escritorio): fijo, solo íconos u oculto (common.js -> cambiarModoMenu)
  html += `<div class="menu-modos" role="group" aria-label="Modo del menú">
      <button type="button" data-modo="fijo" data-on-click="cambiarModoMenu" data-args='["fijo"]' title="Menú fijo"><i class="fas fa-thumbtack"></i></button>
      <button type="button" data-modo="iconos" data-on-click="cambiarModoMenu" data-args='["iconos"]' title="Solo íconos"><i class="fas fa-bars"></i></button>
      <button type="button" data-modo="oculto" data-on-click="cambiarModoMenu" data-args='["oculto"]' title="Ocultar (aparece al acercar el mouse a la izquierda)"><i class="fas fa-eye-slash"></i></button>
    </div>`;
  sidebar.innerHTML = html;

  // Precarga: al pasar el mouse (o tocar) un módulo, el navegador adelanta su descarga y el cambio es casi inmediato
  const precargados = new Set();
  const precargar = (e) => {
    const a = e.target.closest && e.target.closest('a[data-ir], a[href]');
    const href = a && (a.dataset.ir || a.getAttribute('href')); // data-ir: enlace sin ruta visible (common.js)
    if (!href || href === '#' || href.startsWith('http') || href.startsWith('/paginaweb') || precargados.has(href) || a.classList.contains('active')) return;
    precargados.add(href);
    const link = document.createElement('link');
    link.rel = 'prefetch';
    link.href = href;
    document.head.appendChild(link);
  };
  sidebar.addEventListener('mouseover', precargar);
  sidebar.addEventListener('touchstart', precargar, { passive: true });

  // Mantener la posición del menú al cambiar de pantalla
  const scroll = sessionStorage.getItem('sidebarScrollTop');
  if (scroll) sidebar.scrollTop = parseInt(scroll, 10);
})();
