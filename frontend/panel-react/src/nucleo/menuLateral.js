// Modo del menú lateral (las mismas claves que el panel antiguo, frontend/panel/js/common.js):
//   fijo = abierto con textos | iconos = angosto, solo íconos
// El modo "oculto" (aparecía al acercar el mouse al borde) se quitó el 19/11 por confuso: quien lo tenía guardado
// vuelve al menú completo.
// En celular el menú es un panel que se abre y se cierra (body.menu-movil-abierto).
const html = () => document.documentElement.classList;
export const esCelular = () => window.matchMedia('(max-width: 767.98px)').matches;

export function modoMenu() {
  return html().contains('menu-oculto') ? 'oculto' : html().contains('menu-iconos') ? 'iconos' : 'fijo';
}

export function cambiarModoMenu(modo) {
  const m = modo === 'iconos' ? 'iconos' : 'fijo';
  html().remove('menu-iconos', 'menu-oculto', 'menu-asomado');
  if (m === 'iconos') html().add('menu-iconos');
  try { localStorage.setItem('girlfit_menu_modo', m); localStorage.removeItem('girlfit_sidebar_collapsed'); } catch (e) { /* sin almacenamiento */ }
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
