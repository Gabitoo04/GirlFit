// =============================================
// GIRL FIT - Tema y menú antes de pintar la página
// =============================================
// Se carga en el <head> (sin defer) para que no se vea un parpadeo del tema claro o del menú.
// Antes era un <script> en línea repetido en cada vista; en archivo lo permite la política CSP.
// URL fija (marco.html): el login y la recuperación siempre a pantalla completa, aunque la sesión venza
// dentro del marco o se llegue desde "Acceso personal" de la página web
if (window.top !== window.self && /\/(login|recuperar)(\.html)?$/.test(location.pathname)) {
  window.top.location.replace(location.href);
}
if (localStorage.getItem('girlfit_theme') === 'dark') {
  document.documentElement.classList.add('dark-theme');
}
// Modo del menú lateral: fijo | iconos | oculto (aparece al acercar el mouse al borde izquierdo).
// Quien ya tenía el menú contraído con la versión anterior entra en "iconos".
(function () {
  var modo = localStorage.getItem('girlfit_menu_modo') ||
    (localStorage.getItem('girlfit_sidebar_collapsed') === 'true' ? 'iconos' : 'fijo');
  if (modo === 'iconos' || modo === 'oculto') document.documentElement.classList.add('menu-' + modo);
})();
