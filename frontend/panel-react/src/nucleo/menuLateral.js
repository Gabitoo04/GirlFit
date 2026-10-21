// Modo del menú lateral (los mismos estados y claves que el panel antiguo, frontend/panel/js/common.js):
//   fijo   = abierto con textos | iconos = angosto, solo íconos
//   oculto = no ocupa espacio; aparece al acercar el mouse al borde izquierdo ("menu-asomado")
// En celular el menú es un panel que se abre y se cierra (body.menu-movil-abierto).
const html = () => document.documentElement.classList;
export const esCelular = () => window.matchMedia('(max-width: 767.98px)').matches;

export function modoMenu() {
  return html().contains('menu-oculto') ? 'oculto' : html().contains('menu-iconos') ? 'iconos' : 'fijo';
}

export function cambiarModoMenu(modo) {
  html().remove('menu-iconos', 'menu-oculto', 'menu-asomado');
  if (modo === 'iconos' || modo === 'oculto') html().add('menu-' + modo);
  if (modo === 'oculto' && document.activeElement) document.activeElement.blur();
  try { localStorage.setItem('girlfit_menu_modo', modo); localStorage.removeItem('girlfit_sidebar_collapsed'); } catch (e) { /* sin almacenamiento */ }
}

// Botón ☰ (el de cada módulo, también los antiguos dentro del marco)
// Momento en que el ☰ mostró el menú oculto: el "esconder al alejar el mouse" no lo cierra justo después
let asomadoPorBoton = 0;
export const recienAsomado = () => Date.now() - asomadoPorBoton < 1000;

export function alternarMenu() {
  if (esCelular()) { document.body.classList.toggle('menu-movil-abierto'); return; }
  const modo = modoMenu();
  if (modo === 'oculto') { if (html().toggle('menu-asomado')) asomadoPorBoton = Date.now(); }
  else cambiarModoMenu(modo === 'fijo' ? 'iconos' : 'fijo');
}

export function cerrarMenu() {
  document.body.classList.remove('menu-movil-abierto');
  html().remove('menu-asomado');
}
