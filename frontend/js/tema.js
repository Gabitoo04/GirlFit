// =============================================
// GIRL FIT - Tema y menú antes de pintar la página
// =============================================
// Se carga en el <head> (sin defer) para que no se vea un parpadeo del tema claro o del menú abierto.
// Antes era un <script> en línea repetido en cada vista; en archivo lo permite la política CSP.
if (localStorage.getItem('girlfit_theme') === 'dark') {
  document.documentElement.classList.add('dark-theme');
}
if (localStorage.getItem('girlfit_sidebar_collapsed') === 'true') {
  document.documentElement.classList.add('force-collapsed');
}
