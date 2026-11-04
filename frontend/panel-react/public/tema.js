// =============================================
// GIRL FIT - Tema y menú antes de pintar la página (panel React)
// =============================================
// Se carga en el <head> (sin defer) para que no se vea un parpadeo del tema claro o del menú.
// Va en archivo y no en línea porque así lo permite la política CSP.
// Tema oscuro cambiado en otra pestaña: se aplica también aquí sin recargar
window.addEventListener('storage', function (e) {
  if (e.key === 'girlfit_theme') {
    document.documentElement.classList.toggle('dark-theme', e.newValue === 'dark');
    if (document.body) document.body.classList.toggle('dark-theme', e.newValue === 'dark');
  }
});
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
// Transición entre pantallas (CSS @view-transition): si se cambia de pantalla muy rápido, el navegador
// cancela la animación y rechaza sus promesas ("Transition was aborted... Page already revealed").
// No afecta a la usuaria, pero sin atenderlas aparecen como errores de JavaScript en la consola.
(function () {
  function atender(e) {
    var t = e.viewTransition;
    if (!t) return;
    ['ready', 'finished', 'updateCallbackDone'].forEach(function (p) { if (t[p] && t[p].catch) t[p].catch(function () {}); });
  }
  window.addEventListener('pagereveal', atender);
  // Respaldo: si la promesa ya se rechazó antes de atenderla, se descarta solo ese aviso
  window.addEventListener('unhandledrejection', function (e) {
    var r = e.reason;
    if (r && r.name === 'InvalidStateError' && /Transition was aborted/.test(r.message)) e.preventDefault();
  });
  window.addEventListener('pageswap', atender);
})();
