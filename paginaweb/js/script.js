/* global.js -> va en TODAS las páginas (antes que el JS de cada página) */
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
  // Logo activo (Gestión de Tienda → Logos): se cambia en todas las páginas abiertas, también el ícono de la pestaña
  function cambiarLogo() {
    const v = '?v=' + Date.now();
    document.querySelectorAll('img[src^="/img/logo-web.png"]').forEach(function (img) { img.src = '/img/logo-web.png' + v; });
    document.querySelectorAll('link[rel="icon"]').forEach(function (l) { l.href = '/img/logo.png' + v; });
  }
  function actualizar(areas) {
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
      socket.on('disconnect', function () { seCorto = true; });
      socket.on('connect', function () { if (seCorto) { seCorto = false; actualizar(TODAS); } });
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
    if (nueva || a.dataset.irNueva) window.open(a.dataset.ir, '_blank', 'noopener'); else window.location.assign(a.dataset.ir);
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
    decimal: (v) => { const [e, ...d] = v.replace(/[^\d.]/g, '').split('.'); return d.length ? `${e}.${d.join('').slice(0, 2)}` : e; }
  };
  document.addEventListener('input', (e) => {
    const el = e.target, regla = el && el.dataset && limpiar[el.dataset.solo];
    if (!regla) return;
    const limpio = regla(el.value);
    if (limpio !== el.value) el.value = limpio;
  });
})();