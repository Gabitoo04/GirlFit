// =============================================
// GIRL FIT - URL fija (marco.html)
// =============================================
// La barra del navegador muestra siempre /dashboard (sistema) o /web (página web): el módulo se carga dentro
// del marco. Se recuerda el último módulo de la pestaña, así F5 vuelve a él; Atrás/Adelante funcionan porque
// el marco guarda su propio historial. Si se escribe una dirección directa (/clientes), se abre ese módulo.
// Nombre del gimnasio (Configuración → Datos del gimnasio): el servidor lo deja en <meta name="gf-marca">
function marcaWeb() { const m = document.querySelector('meta[name="gf-marca"]'); return (m && m.content) || 'GIRL FIT'; }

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
  const meta = document.querySelector('meta[name="gf-marca"]');
  const mixto = meta && meta.getAttribute('data-publico') === 'mixto';
  document.title = web ? marcaWeb() + (mixto ? ' | Gimnasio' : ' | Gimnasio solo para mujeres') : marcaWeb();

  // La web cambia de sección sin recargar (frontend/web/js/script.js) y avisa cuál es, para que F5 vuelva a ella
  window.GF_marcoGuardar = (r) => { if (valida(r)) guardar(r); };

  // Cambio de módulo sin parpadeo: el módulo nuevo se carga en un marco escondido DETRÁS del actual y recién
  // cuando ya está dibujado se cambian. Así nunca se ve la página en blanco ni el menú lateral redibujándose.
  // (La transición @view-transition del CSS no funciona dentro de un iframe.) Los módulos llaman a
  // window.top.GF_marcoIr(ruta) al tocar un enlace interno (common.js y web/js/script.js).
  let marco = document.getElementById('marco');
  const barra = document.getElementById('marcoCarga');
  let siguiente = null; // marco que se está cargando (si tocan otro enlace antes, se descarta)

  function alCargar(f) {
    try {
      const w = f.contentWindow;
      const ruta = w.location.pathname + w.location.search + w.location.hash;
      // El título de la pestaña queda fijo; si dentro del marco se pasó del sistema a la web (o al revés), no se guarda
      if (w.location.pathname.startsWith('/paginaweb') === web) guardar(ruta);
      w.focus(); // el teclado (Tab, flechas, scroll) actúa sobre el módulo
    } catch (e) { /* página de otro origen: no se toca */ }
  }
  marco.addEventListener('load', () => alCargar(marco));
  marco.src = destino;

  function cargar(ruta) {
    if (siguiente) siguiente.remove();
    const nuevo = marco.cloneNode(false);           // mismos permisos (cámara, pagos...) y estilo
    nuevo.removeAttribute('id');
    nuevo.classList.add('marco-cargando');
    siguiente = nuevo;
    barra.classList.add('activa');
    nuevo.addEventListener('load', function primera() {
      nuevo.removeEventListener('load', primera);
      if (siguiente !== nuevo) return;
      // Dos cuadros de espera: el navegador ya pintó la página nueva antes de mostrarla
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (siguiente !== nuevo) return;
        nuevo.classList.remove('marco-cargando');
        nuevo.id = 'marco';
        marco.remove();
        marco = nuevo;
        siguiente = null;
        barra.classList.remove('activa');
        alCargar(marco);
        nuevo.addEventListener('load', () => alCargar(nuevo)); // navegaciones internas del módulo (formularios, etc.)
      }));
    });
    nuevo.src = ruta;
    document.body.appendChild(nuevo);
  }

  // Atrás/Adelante del navegador entre módulos
  history.replaceState({ gfMarco: destino }, '', FIJA);
  window.addEventListener('popstate', (e) => { if (e.state && valida(e.state.gfMarco)) cargar(e.state.gfMarco); });

  window.GF_marcoIr = function (ruta) {
    if (!valida(ruta)) return false;
    history.pushState({ gfMarco: ruta }, '', FIJA);
    cargar(ruta);
    return true;
  };
})();

// App instalable: el service worker del PANEL (/sw.js) solo se registra en el sistema. La web pública no lo registra,
// para que el navegador no ofrezca instalar el panel a las clientas (la app de ellas es /app, con su propio /app/sw.js).
if ('serviceWorker' in navigator && window.isSecureContext && !/^\/(web|paginaweb)/.test(location.pathname)) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}

// Transición entre pantallas cancelada por cambiar muy rápido: no es un error para la usuaria (ver tema.js)
window.addEventListener('unhandledrejection', function (e) {
  var r = e.reason;
  if (r && r.name === 'InvalidStateError' && /Transition was aborted/.test(r.message)) e.preventDefault();
});
