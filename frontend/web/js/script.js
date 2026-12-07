// Nombre del gimnasio (Configuración → Datos del gimnasio): el servidor lo deja en <meta name="gf-marca">
function marcaWeb() { const m = document.querySelector('meta[name="gf-marca"]'); return (m && m.content) || 'GIRL FIT'; }

/* script.js -> va en TODAS las páginas (antes que el JS de cada página) */
window.GF = window.GF || {};
GF.esc = function (t) {
  return String(t === undefined || t === null ? '' : t).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
};

document.addEventListener('DOMContentLoaded', function () {

  /* ============ CARGAR CONFIGURACIÓN WEB (REDES) ============ */
  function cargarContacto() {
    fetch('/api/config_web').then(r => r.json()).then(cfg => {
      if (cfg.whatsapp) {
        const wa = document.getElementById('web-wa');
        if (wa) { wa.href = cfg.whatsapp; wa.target = "_blank"; }
      }
      if (cfg.instagram) {
        const ig = document.getElementById('web-ig');
        if (ig) { ig.href = cfg.instagram; ig.target = "_blank"; }
      }
      if (cfg.tiktok) {
        const tk = document.getElementById('web-tk');
        if (tk) { tk.href = cfg.tiktok; tk.target = "_blank"; }
      }
      // Teléfono y correo del pie de página (Gestión de Tienda)
      document.querySelectorAll('.footer-gf a').forEach(function (a) {
        if (cfg.telefono && a.querySelector('.bi-whatsapp')) {
          a.innerHTML = '<i class="bi bi-whatsapp me-2"></i>' + String(cfg.telefono).replace(/[<>&"]/g, '');
          a.href = cfg.whatsapp || ('tel:' + String(cfg.telefono).replace(/[^\d+]/g, ''));
          if (cfg.whatsapp) a.target = '_blank';
        }
        if (cfg.correo && /^[^\s@<>"]+@[^\s@<>"]+\.[A-Za-z]{2,}$/.test(cfg.correo) && a.querySelector('.bi-envelope')) {
          a.innerHTML = '<i class="bi bi-envelope me-2"></i>' + cfg.correo;
          a.href = 'mailto:' + cfg.correo;
        }
      });
      if (cfg.facebook) {
        const fb = document.getElementById('web-fb');
        if (fb) { fb.href = cfg.facebook; fb.target = "_blank"; }
      }
    }).catch(e => console.log('Error cargando redes sociales.'));
  }
  cargarContacto();

  /* ============ TIEMPO REAL ============ */
  // Aquí solo se redibuja el contacto. Cada página escucha "gf:actualizado" y se redibuja sola.
  const TODAS = ['contacto', 'entrenadoras', 'espacios', 'portada', 'sedes', 'planes', 'productos', 'legal', 'cuentas', 'logo', 'aforo'];

  /* ============ AFORO EN VIVO ============ */
  // <div id="aforoWeb"> en el inicio y en Locales: cuántas personas hay ahora (se actualiza con cada ingreso
  // y cada 5 minutos, porque la gente se va retirando)
  const NIVEL_AFORO = { Tranquilo: 'aforo-tranquilo', Moderado: 'aforo-moderado', Lleno: 'aforo-lleno' };
  function cargarAforo() {
    const caja = document.getElementById('aforoWeb');
    if (!caja) return;
    fetch('/api/publico/aforo').then(function (r) { return r.json(); }).then(function (a) {
      if (!a || !a.activo) { caja.classList.add('d-none'); return; }
      caja.className = 'aforo-web ' + (NIVEL_AFORO[a.nivel] || '');
      caja.innerHTML = '<span class="aforo-punto"></span><span><strong>Ahora en el gimnasio:</strong> ' + a.personas + ' persona' + (a.personas === 1 ? '' : 's') +
        ' · ' + a.nivel + '</span><span class="aforo-barra" title="' + a.porcentaje + '% del aforo"><span style="width:' + Math.max(4, a.porcentaje) + '%"></span></span>';
    }).catch(function () { caja.classList.add('d-none'); });
  }
  cargarAforo();
  setInterval(cargarAforo, 5 * 60 * 1000);
  /* ============ DESCARGA LA APP ============ */
  // <section data-descarga-app> en el inicio y en Mi cuenta. Android (o computadora): botón para bajar el APK.
  // iPhone: el APK no sirve, se agrega a la pantalla de inicio desde Safari. Dentro de la app no se muestra.
  function pintarDescargaApp() {
    const cajas = document.querySelectorAll('[data-descarga-app]');
    if (!cajas.length || document.documentElement.classList.contains('modo-app')) return;
    fetch('/api/publico/app').then(function (r) { return r.json(); }).then(function (a) {
      const ua = navigator.userAgent || '';
      const iphone = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
      if (!a.android && !iphone) return;
      const appUrl = location.origin + a.web;
      const android = a.android ? '<a class="btn-inscribete app-descarga-btn" href="/app/girlfit.apk" download><i class="bi bi-android2"></i><span>Descargar ' + marcaWeb() + '</span></a>' +
        '<p class="app-descarga-nota">Archivo APK · ' + String(a.tamano_mb).replace('.', ',') + ' MB. Al abrirlo, permite instalar apps de esta fuente.</p>' : '';
      const ios = '<p class="app-descarga-nota"><i class="bi bi-apple"></i> <strong>¿Tienes iPhone?</strong> Abre <a href="' + GF.esc(a.web) + '">' + GF.esc(appUrl.replace(/^https?:\/\//, '')) + '</a> en Safari, toca <i class="bi bi-box-arrow-up"></i> Compartir y luego <strong>Agregar a inicio</strong>.</p>';
      const html = '<div class="app-descarga-icono"><img src="/img/app/girlfit-maskable-512.png" alt=""></div>' +
        '<div class="app-descarga-texto"><h2>Lleva ' + marcaWeb() + ' en tu celular</h2>' +
        '<p>Tu membresía, tu rutina con la guía de cada ejercicio, tus clases y tu progreso, a un toque. Entras una vez y la app te recuerda.</p>' +
        (iphone ? ios : android + ios) + '</div>';
      cajas.forEach(function (c) { c.querySelector('.app-descarga').innerHTML = html; c.classList.remove('d-none'); });
    }).catch(function () { /* sin la sección */ });
  }
  pintarDescargaApp();

  // Al cambiar de sección sin recargar: contacto del pie, aforo y descarga de la app de la nueva página
  GF.pintarComunes = function () { cargarContacto(); cargarAforo(); pintarDescargaApp(); };

  // ---------- Sesión de Mi cuenta en la barra: nombre de quien ingresó, con "Mi cuenta" y "Cerrar sesión" ----------
  // Así se nota en cualquier página que la sesión sigue abierta (por ejemplo, en una computadora compartida).
  GF.sesion = null;
  function pintarSesion() {
    const lado = document.querySelector('.navbar-gf .btn-inscribete');
    const zona = lado && lado.parentElement;
    if (!zona) return Promise.resolve(null);
    return fetch('/api/publico/mi-cuenta/sesion', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; })
      .then(function (s) {
        GF.sesion = s;
        let chip = zona.querySelector('.gf-sesion');
        if (!s || !s.id) {
          if (chip) chip.remove();
          lado.classList.remove('d-none');
          document.dispatchEvent(new CustomEvent('gf:sesion', { detail: null }));
          return null;
        }
        const nombre = String(s.nombre || '').trim().split(/\s+/)[0] || 'Mi cuenta';
        const varias = s.cuentas && s.cuentas.length > 1;
        if (!chip) {
          chip = document.createElement('div');
          chip.className = 'dropdown gf-sesion';
          zona.insertBefore(chip, lado);
        }
        chip.innerHTML = `
          <button type="button" class="gf-sesion-boton dropdown-toggle" data-bs-toggle="dropdown" aria-expanded="false" title="Sesión abierta en este dispositivo">
            <span class="gf-sesion-avatar">${GF.esc(nombre.charAt(0).toUpperCase())}</span>
            <span class="gf-sesion-nombre">${GF.esc(nombre)}</span>
          </button>
          <ul class="dropdown-menu dropdown-menu-end">
            <li><span class="dropdown-item-text small text-muted">Sesión abierta${varias ? ' · ' + s.cuentas.length + ' cuentas' : ''}</span></li>
            <li><a class="dropdown-item" href="mi-cuenta.html"><i class="bi bi-person-circle me-2"></i>Mi cuenta</a></li>
            <li><hr class="dropdown-divider"></li>
            <li><button type="button" class="dropdown-item text-danger" data-gf-salir><i class="bi bi-box-arrow-right me-2"></i>Cerrar sesión</button></li>
          </ul>`;
        lado.classList.add('d-none'); // ya es socia: en su lugar se ve su nombre
        document.dispatchEvent(new CustomEvent('gf:sesion', { detail: s }));
        return s;
      });
  }
  GF.pintarSesion = pintarSesion;
  document.addEventListener('click', function (e) {
    if (!e.target.closest('[data-gf-salir]')) return;
    fetch('/api/publico/mi-cuenta/salir', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
      .catch(function () { /* igual se repinta */ })
      .then(function () {
        if (/mi-cuenta\.html$/.test(location.pathname)) location.reload();
        else pintarSesion();
      });
  });
  pintarSesion();
  // Logo activo (Gestión de Tienda → Logos): se cambia en todas las páginas abiertas, también el ícono de la pestaña
  function cambiarLogo() {
    const v = '?v=' + Date.now();
    document.querySelectorAll('img[src^="/img/logo-web.png"]').forEach(function (img) { img.src = '/img/logo-web.png' + v; });
    document.querySelectorAll('link[rel="icon"]').forEach(function (l) { l.href = '/img/logo.png' + v; });
  }
  // Cambió el nombre del gimnasio (Datos del gimnasio): se reemplaza el nombre anterior en los textos, el título y
  // los textos alternativos de la página abierta, sin recargarla
  function cambiarMarca() {
    const meta = document.querySelector('meta[name="gf-marca"]');
    const antes = meta && meta.content;
    fetch('/api/publico/legal').then(function (r) { return r.json(); }).then(function (d) {
      const nuevo = d && d.empresa && d.empresa.nombre_comercial;
      // Cambió el público (solo mujeres / mixto): cambian bloques enteros de la página, se vuelve a cargar
      if (meta && d && d.empresa && d.empresa.publico && meta.getAttribute('data-publico') !== d.empresa.publico) { location.reload(); return; }
      if (!antes || !nuevo || nuevo === antes) return;
      meta.content = nuevo;
      const cambiar = function (t) { return t.split(antes).join(nuevo); };
      document.title = cambiar(document.title);
      const recorrido = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (recorrido.nextNode()) { const n = recorrido.currentNode; if (n.nodeValue.indexOf(antes) >= 0) n.nodeValue = cambiar(n.nodeValue); }
      document.querySelectorAll('[alt], [title], [aria-label]').forEach(function (el) {
        ['alt', 'title', 'aria-label'].forEach(function (a) { const v = el.getAttribute(a); if (v && v.indexOf(antes) >= 0) el.setAttribute(a, cambiar(v)); });
      });
    }).catch(function () { /* sin conexión: se verá al recargar */ });
  }
  function actualizar(areas) {
    if (areas.indexOf('marca') >= 0) cambiarMarca();
    if (areas.indexOf('contacto') >= 0) cargarContacto();
    if (areas.indexOf('logo') >= 0) cambiarLogo();
    if (areas.indexOf('aforo') >= 0) cargarAforo();
    document.dispatchEvent(new CustomEvent('gf:actualizado', { detail: { areas: areas } }));
  }
  window.GF_actualizar = actualizar;
  (function conectarTiempoReal() {
    const iniciar = function () {
      if (!window.io) return;
      const socket = window.io('/web', { transports: ['websocket', 'polling'] });
      let seCorto = false;
      socket.on('actualizado', function (d) { actualizar(Array.isArray(d && d.areas) ? d.areas : TODAS); });
      // GF_tiempoRealConectado: si ya llegan los avisos (lo usan las pruebas para no adivinar cuándo conectó)
      socket.on('disconnect', function () { seCorto = true; window.GF_tiempoRealConectado = false; });
      socket.on('connect', function () { window.GF_tiempoRealConectado = true; if (seCorto) { seCorto = false; actualizar(TODAS); } });
    };
    if (window.io) return iniciar();
    const s = document.createElement('script');
    s.src = '/socket.io/socket.io.js';
    s.onload = iniciar;
    document.head.appendChild(s);
  })();

  /* ============ Cerrar el menú móvil al hacer clic en un link ============ */
  document.querySelectorAll('.nav-gf .nav-link').forEach(function (link) {
    link.addEventListener('click', function () {
      const navCollapse = document.getElementById('navGf');
      if (navCollapse && navCollapse.classList.contains('show') && typeof bootstrap !== 'undefined') {
        bootstrap.Collapse.getOrCreateInstance(navCollapse).hide();
      }
    });
  });

});

/* ============ EFECTOS AL HACER SCROLL (todas las páginas) ============ */
(function () {
  const sinMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SELECTOR = '.section-heading, .beneficio, .espacio-card, .trainer-card, .plan-card, .producto-card, .local-card, .inicio-llamado, .inicio-foto, .inicio-subtitulo, .espacio-fila-media, .espacio-fila-texto';

  // 1. Aparición
  if (!sinMovimiento && 'IntersectionObserver' in window) {
    document.documentElement.classList.add('js-aparecer');
    const observador = new IntersectionObserver(function (entradas) {
      entradas.forEach(function (e) {
        if (!e.isIntersecting) return;
        e.target.classList.add('visible');
        observador.unobserve(e.target);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    const preparar = function (raiz) {
      (raiz.matches && raiz.matches(SELECTOR) ? [raiz] : []).concat(Array.from(raiz.querySelectorAll ? raiz.querySelectorAll(SELECTOR) : []))
        .forEach(function (el) {
          if (el.classList.contains('aparecer')) return;
          el.classList.add('aparecer');
          const columna = el.closest('[class*="col-"]');
          const posicion = columna && columna.parentElement ? Array.prototype.indexOf.call(columna.parentElement.children, columna) : 0;
          el.style.transitionDelay = (posicion % 4) * 90 + 'ms';
          observador.observe(el);
        });
    };
    preparar(document.body);
    new MutationObserver(function (cambios) {
      cambios.forEach(function (c) { c.addedNodes.forEach(function (n) { if (n.nodeType === 1) preparar(n); }); });
    }).observe(document.body, { childList: true, subtree: true });
  }

  // 2. Menú superior al bajar
  const menu = document.querySelector('.navbar-gf');
  // 3. Volver arriba
  const arriba = document.createElement('button');
  arriba.type = 'button';
  arriba.className = 'btn-arriba' + (document.querySelector('.btn-carrito-flotante') ? ' con-carrito' : '');
  arriba.setAttribute('aria-label', 'Volver arriba');
  arriba.innerHTML = '<i class="bi bi-arrow-up"></i>';
  arriba.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: sinMovimiento ? 'auto' : 'smooth' }); });
  document.body.appendChild(arriba);

  let pendiente = false;
  const alBajar = function () {
    pendiente = false;
    const y = window.scrollY;
    if (menu) menu.classList.toggle('navbar-bajando', y > 30);
    arriba.classList.toggle('mostrar', y > 500);
  };
  window.addEventListener('scroll', function () {
    if (!pendiente) { pendiente = true; requestAnimationFrame(alBajar); }
  }, { passive: true });
  alBajar();
})();

/* ============ ENLACES SIN RUTA VISIBLE (URL fija /web) ============ */
(function () {
  function ocultar(raiz) {
    const enlaces = raiz.matches && raiz.matches('a[href]') ? [raiz] : Array.from(raiz.querySelectorAll ? raiz.querySelectorAll('a[href]') : []);
    enlaces.forEach(function (a) {
      const href = a.getAttribute('href');
      if (!href || /^(mailto|tel):/i.test(href)) return;
      if (href === '#') { a.removeAttribute('href'); a.setAttribute('role', 'link'); if (!a.hasAttribute('tabindex')) a.tabIndex = 0; return; }
      let url;
      try { url = new URL(href, location.href); } catch (e) { return; }
      if (url.origin !== location.origin || href.charAt(0) === '#') return;
      a.dataset.ir = url.pathname + url.search + url.hash;
      if (a.target === '_blank') a.dataset.irNueva = '1';
      a.removeAttribute('href');
      a.removeAttribute('target');
      a.setAttribute('role', 'link');
      if (!a.hasAttribute('tabindex')) a.tabIndex = 0;
    });
  }
  function abrir(a, nueva) {
    if (nueva || a.dataset.irNueva) window.open(a.dataset.ir, '_blank', 'noopener');
    // Fuera de la web (Acceso personal, Trabaja con nosotros, portal del repartidor): en la pestaña completa, con su
    // propia dirección; dentro del marco quedaba arriba /web aunque la página fuera otra
    else if (!/^\/paginaweb\//.test(new URL(a.dataset.ir, location.href).pathname)) window.top.location.assign(a.dataset.ir);
    else if (!(GF.navegar && GF.navegar(a.dataset.ir))) { // sin recargar (ver abajo)
      // Otra página: dentro del marco se carga detrás de la actual, sin parpadeo (compartido/js/marco.js)
      let hecho = false;
      try { hecho = window.top !== window && typeof window.top.GF_marcoIr === 'function' && window.top.GF_marcoIr(a.dataset.ir); } catch (e) { hecho = false; }
      if (!hecho) window.location.assign(a.dataset.ir);
    }
  }
  document.addEventListener('click', function (e) {
    const a = e.target.closest && e.target.closest('a[data-ir]');
    if (!a) return;
    e.preventDefault();
    abrir(a, e.ctrlKey || e.metaKey || e.shiftKey);
  });
  document.addEventListener('auxclick', function (e) {
    const a = e.button === 1 && e.target.closest && e.target.closest('a[data-ir]');
    if (a) { e.preventDefault(); abrir(a, true); }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target.matches && e.target.matches('a[role="link"]:not([href])')) e.target.click();
  });
  ocultar(document);
  new MutationObserver(function (cambios) {
    cambios.forEach(function (c) { c.addedNodes.forEach(function (n) { if (n.nodeType === 1) ocultar(n); }); });
  }).observe(document.documentElement, { childList: true, subtree: true });
})();

/* ============ Campos que solo aceptan ciertos caracteres: <input data-solo="..."> ============ */
(function soloCaracteres() {
  const limpiar = {
    digitos: (v) => v.replace(/\D/g, ''),
    documento: (v) => v.replace(/[^A-Za-z0-9]/g, '').toUpperCase(),
    telefono: (v) => v.replace(/[^\d+\s-]/g, ''),
    // La coma cuenta como punto decimal ("10,50"): antes se borraba y quedaba 1050
    decimal: (v) => { const [e, ...d] = v.replace(/,/g, '.').replace(/[^\d.]/g, '').split('.'); return d.length ? `${e}.${d.join('').slice(0, 2)}` : e; }
  };
  document.addEventListener('input', (e) => {
    const el = e.target, regla = el && el.dataset && limpiar[el.dataset.solo];
    if (!regla) return;
    const limpio = regla(el.value);
    if (limpio !== el.value) el.value = limpio;
  });
})();

/* ============ NAVEGACIÓN SIN RECARGAR (la barra se queda quieta) ============ */
// Al pasar de una sección a otra de la web no se recarga la página: se trae la nueva, se cambia solo el
// contenido (la barra de arriba sigue en su sitio, abierta si el mouse está encima) y se ejecuta el JS de esa
// sección. Los oyentes y temporizadores que deja el JS de cada sección (frontend/web/js/*.js) se quitan al salir,
// así no se duplican al volver. Ante cualquier problema se abre la página de la forma normal.
(function navegacionSinRecargar() {
  if (!window.fetch || !window.DOMParser || !history.pushState || !window.Promise) return;
  const PAGINA = /^\/paginaweb\/pages\/[\w-]+\.html$/;
  const DE_SECCION = /\/paginaweb\/js\/(?!script\.js)[\w-]+\.js/; // JS propio de cada sección
  const sinQuery = function (u) { return String(u).split('?')[0].split('#')[0]; };

  // Registro de lo que deja el JS de la sección actual (se reconoce por la pila de llamadas)
  let oyentes = [], intervalos = [], listos = null;
  const deSeccion = function () { return DE_SECCION.test(new Error().stack || ''); };
  const agregar = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (tipo, fn, op) {
    if (this === document && tipo === 'DOMContentLoaded' && listos) { listos.push(fn); return; } // la página ya cargó
    if ((this === document || this === window) && deSeccion()) oyentes.push([this, tipo, fn, op]);
    return agregar.call(this, tipo, fn, op);
  };
  const intervaloNativo = window.setInterval;
  window.setInterval = function () {
    const id = intervaloNativo.apply(window, arguments);
    if (deSeccion()) intervalos.push(id);
    return id;
  };
  function soltarSeccion() {
    oyentes.forEach(function (o) { o[0].removeEventListener(o[1], o[2], o[3]); });
    intervalos.forEach(function (id) { clearInterval(id); });
    oyentes = []; intervalos = [];
  }

  const cargarScript = function (src) {
    return new Promise(function (ok, mal) {
      const s = document.createElement('script');
      s.src = src; s.async = false;
      s.onload = ok; s.onerror = mal;
      document.body.appendChild(s);
    });
  };
  const cargarEstilo = function (href) {
    return new Promise(function (ok) {
      const l = document.createElement('link');
      l.rel = 'stylesheet'; l.href = href; l.media = 'print'; // se descarga sin aplicarse todavía
      l.dataset.gfNuevo = '1';
      l.onload = l.onerror = function () { ok(l); };
      setTimeout(function () { ok(l); }, 4000);
      document.head.appendChild(l);
    });
  };

  let navegando = false, siguiente = null;
  async function ir(ruta, opciones) {
    opciones = opciones || {};
    if (navegando) { siguiente = [ruta, opciones]; return; } // clic rápido: se abre al terminar la anterior
    navegando = true;
    try {
      const r = await fetch(ruta, { credentials: 'same-origin' });
      if (!r.ok || !/text\/html/.test(r.headers.get('content-type') || '')) throw new Error('sin página');
      const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
      const navNueva = doc.querySelector('.navbar-gf'), nav = document.querySelector('.navbar-gf');
      if (!navNueva || !nav) throw new Error('sin barra');
      const urlAbs = function (el, attr) { return new URL(el.getAttribute(attr), r.url).href; };

      // Estilos: se descargan antes de cambiar, para que no se vea el contenido sin formato
      const actuales = Array.from(document.querySelectorAll('link[rel="stylesheet"]'));
      const nuevos = Array.from(doc.querySelectorAll('link[rel="stylesheet"]')).map(function (l) { return urlAbs(l, 'href'); });
      const faltan = nuevos.filter(function (h) { return !actuales.some(function (l) { return sinQuery(l.href) === sinQuery(h); }); });
      const agregados = await Promise.all(faltan.map(cargarEstilo));

      // Scripts de la nueva página en orden: las librerías y script.js una sola vez; el de la sección, siempre
      const yaCargados = Array.from(document.querySelectorAll('script[src]')).map(function (s) { return sinQuery(s.src); });
      const scripts = Array.from(doc.querySelectorAll('script[src]')).map(function (s) { return urlAbs(s, 'src'); })
        .filter(function (src) { return DE_SECCION.test(src) || yaCargados.indexOf(sinQuery(src)) < 0; });

      const cambiar = function () {
        soltarSeccion();
        // Estilos: se aplican los nuevos y se quitan los de la sección anterior
        agregados.forEach(function (l) { l.media = 'all'; delete l.dataset.gfNuevo; });
        actuales.forEach(function (l) { if (!nuevos.some(function (h) { return sinQuery(h) === sinQuery(l.href); })) l.remove(); });
        // Barra: solo cambia cuál sección está marcada
        const enlaces = nav.querySelectorAll('.nav-link, .btn-inscribete'), enlacesNuevos = navNueva.querySelectorAll('.nav-link, .btn-inscribete');
        enlaces.forEach(function (a, i) {
          const n = enlacesNuevos[i];
          if (!n) return;
          a.classList.toggle('active', n.classList.contains('active'));
          if (n.hasAttribute('aria-current')) a.setAttribute('aria-current', n.getAttribute('aria-current')); else a.removeAttribute('aria-current');
        });
        if (document.activeElement && nav.contains(document.activeElement)) document.activeElement.blur(); // la barra se cierra al salir el mouse
        const menuMovil = document.getElementById('navGf');
        if (menuMovil) menuMovil.classList.remove('show');
        // Contenido: todo menos la barra, el botón "volver arriba" y los scripts
        const arriba = document.querySelector('.btn-arriba');
        Array.from(document.body.children).forEach(function (el) {
          if (el !== nav && el !== arriba && el.tagName !== 'SCRIPT') el.remove();
        });
        document.body.classList.remove('modal-open'); document.body.removeAttribute('style');
        let antesDeLaBarra = true;
        Array.from(doc.body.children).forEach(function (el) {
          if (el.classList.contains('navbar-gf')) { antesDeLaBarra = false; return; }
          if (el.tagName === 'SCRIPT') return;
          const nuevo = document.importNode(el, true);
          if (antesDeLaBarra) document.body.insertBefore(nuevo, nav); else document.body.insertBefore(nuevo, arriba || null);
        });
        document.body.className = doc.body.className;
        document.title = doc.title;
        if (!opciones.desdeHistorial) history.pushState({ gfRuta: ruta }, '', ruta);
        const destino = location.hash && document.getElementById(location.hash.slice(1));
        if (destino) destino.scrollIntoView(); else window.scrollTo(0, 0);
      };
      if (document.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        await document.startViewTransition(cambiar).updateCallbackDone;
      } else cambiar();

      // JS de la sección: sus "DOMContentLoaded" se ejecutan al terminar de cargar
      listos = [];
      for (let i = 0; i < scripts.length; i++) await cargarScript(scripts[i]);
      const pendientes = listos; listos = null;
      pendientes.forEach(function (fn) { try { fn.call(document, new Event('DOMContentLoaded')); } catch (e) { console.error(e); } });
      if (GF.pintarComunes) GF.pintarComunes();
      const arriba = document.querySelector('.btn-arriba');
      if (arriba) arriba.classList.toggle('con-carrito', !!document.querySelector('.btn-carrito-flotante'));
      // URL fija (/web): el marco recuerda la sección para F5
      try { if (window.parent !== window && window.parent.GF_marcoGuardar) window.parent.GF_marcoGuardar(ruta); } catch (e) { /* sin marco */ }
    } catch (e) {
      window.location.assign(ruta); // de la forma normal
    } finally {
      navegando = false;
      listos = null;
      if (siguiente) { const s = siguiente; siguiente = null; ir(s[0], s[1]); }
    }
  }

  history.replaceState({ gfRuta: location.pathname + location.search + location.hash }, '', location.href);
  window.addEventListener('popstate', function (e) {
    if (e.state && e.state.gfRuta) ir(e.state.gfRuta, { desdeHistorial: true });
  });
  // Los enlaces internos (data-ir, ver arriba) llaman aquí; devuelve false si no es una sección de la web
  GF.navegar = function (ruta) {
    const url = new URL(ruta, location.href);
    if (url.origin !== location.origin || !PAGINA.test(url.pathname)) return false;
    if (location.pathname === '/trabaja-con-nosotros') return false; // desde /trabaja-con-nosotros se vuelve a la web completa (/web)
    if (url.pathname === location.pathname && url.search === location.search) {
      const ancla = url.hash && document.getElementById(url.hash.slice(1));
      if (ancla) ancla.scrollIntoView({ behavior: 'smooth' }); else window.scrollTo({ top: 0, behavior: 'smooth' });
      return true;
    }
    ir(url.pathname + url.search + url.hash);
    return true;
  };
})();
