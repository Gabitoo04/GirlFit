// =============================================
// GIRL FIT - URL fija (marco.html)
// =============================================
// La barra del navegador muestra siempre /dashboard (sistema) o /web (página web): el módulo se carga dentro
// del marco. Se recuerda el último módulo de la pestaña, así F5 vuelve a él; Atrás/Adelante funcionan porque
// el marco guarda su propio historial. Si se escribe una dirección directa (/clientes), se abre ese módulo.
(function () {
  const web = location.pathname === '/web' || location.pathname.startsWith('/paginaweb');
  const FIJA = web ? '/web' : '/dashboard';
  const INICIO = web ? '/paginaweb/pages/index.html' : '/dashboard';
  const CLAVE = web ? 'girlfit_marco_web' : 'girlfit_marco_sistema';
  // Solo rutas propias (nunca otra página o "//dominio")
  const valida = (r) => typeof r === 'string' && r.startsWith('/') && !r.startsWith('//');
  const leer = () => { try { return sessionStorage.getItem(CLAVE); } catch (e) { return null; } };
  const guardar = (r) => { try { sessionStorage.setItem(CLAVE, r); } catch (e) { /* sin almacenamiento */ } };

  const pedida = location.pathname === FIJA ? null : location.pathname + location.search + location.hash;
  let destino = pedida || leer();
  if (!valida(destino)) destino = INICIO;
  history.replaceState(null, '', FIJA);
  document.title = web ? 'Girl Fit | Gimnasio solo para mujeres' : 'GIRL FIT';

  // La web cambia de sección sin recargar (frontend/web/js/script.js) y avisa cuál es, para que F5 vuelva a ella
  window.GF_marcoGuardar = (r) => { if (valida(r)) guardar(r); };

  const marco = document.getElementById('marco');
  marco.src = destino;
  marco.addEventListener('load', function () {
    try {
      const w = marco.contentWindow;
      const ruta = w.location.pathname + w.location.search + w.location.hash;
      // El título de la pestaña queda fijo (no muestra en qué módulo se está)
      // Si dentro del marco se pasó del sistema a la web (o al revés), la URL fija acompaña
      const ahoraWeb = w.location.pathname.startsWith('/paginaweb');
      if (ahoraWeb === web) guardar(ruta);
      w.focus(); // el teclado (Tab, flechas, scroll) actúa sobre el módulo
    } catch (e) { /* página de otro origen: no se toca */ }
  });
})();

// App instalable (PWA): registra el service worker (backend/src/app.js -> /sw.js). Si el servidor está
// apagado, la app muestra cómo encenderlo en vez del error del navegador.
if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}

// Transición entre pantallas cancelada por cambiar muy rápido: no es un error para la usuaria (ver tema.js)
window.addEventListener('unhandledrejection', function (e) {
  var r = e.reason;
  if (r && r.name === 'InvalidStateError' && /Transition was aborted/.test(r.message)) e.preventDefault();
});
