document.addEventListener('DOMContentLoaded', function () {

  /* ============ CARGAR CONFIGURACIÓN WEB (REDES) ============ */
  fetch('/api/config_web').then(r => r.json()).then(cfg => {
    if(cfg.whatsapp) {
      const wa = document.getElementById('web-wa');
      if(wa) { wa.href = cfg.whatsapp; wa.target = "_blank"; }
    }
    if(cfg.instagram) {
      const ig = document.getElementById('web-ig');
      if(ig) { ig.href = cfg.instagram; ig.target = "_blank"; }
    }
    if(cfg.tiktok) {
      const tk = document.getElementById('web-tk');
      if(tk) { tk.href = cfg.tiktok; tk.target = "_blank"; }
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
    if(cfg.facebook) {
      const fb = document.getElementById('web-fb');
      if(fb) { fb.href = cfg.facebook; fb.target = "_blank"; }
    }
  }).catch(e => console.log('Error cargando redes sociales.'));


  // Espacios, entrenadoras y sedes se administran en el sistema (módulos Espacios, Entrenadoras y Sedes).
  // Los planes se cargan del sistema (membresías activas) en compras.js

  /* ============ RENDER: Entrenadoras (desde el sistema) ============ */
  const esc = function (t) { return String(t === undefined || t === null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  const entrenadorasGrid = document.getElementById('entrenadorasGrid');
  if (entrenadorasGrid) {
    fetch('/api/publico/entrenadoras').then(function (r) { return r.json(); }).then(function (lista) {
      if (!Array.isArray(lista) || !lista.length) { entrenadorasGrid.innerHTML = '<p class="text-center text-muted">Pronto presentaremos a nuestro equipo.</p>'; return; }
      entrenadorasGrid.innerHTML = lista.map(function (t) {
        return `
        <div class="col-md-6 col-lg-3">
          <div class="trainer-card">
            <div class="trainer-photo">${t.foto ? `<img src="${esc(t.foto)}" alt="${esc(t.nombre)}" style="width:100%;height:100%;object-fit:cover;">` : '<i class="bi bi-person-fill"></i>'}</div>
            <div class="trainer-body">
              <h5>${esc(t.nombre)}</h5>
              <div class="trainer-role">${esc(t.especialidad)}</div>
              <p>${esc(t.descripcion || '')}</p>
              ${t.sede ? `<small class="text-muted"><i class="bi bi-geo-alt"></i> ${esc(t.sede)}</small>` : ''}
            </div>
          </div>
        </div>`;
      }).join('');
    }).catch(function () { entrenadorasGrid.innerHTML = '<p class="text-center text-muted">No se pudo cargar el equipo.</p>'; });
  }

  /* ============ RENDER: Espacios (desde el sistema, con fotos) ============ */
  // Una foto: imagen fija. Varias: carrusel de Bootstrap. Sin fotos: el ícono elegido en el sistema.
  function fotosEspacio(e) {
    if (!e.fotos || !e.fotos.length) return `<div class="espacio-thumb"><i class="bi ${esc(e.icono || 'bi-stars')}"></i></div>`;
    if (e.fotos.length === 1) return `<img class="espacio-foto" src="${esc(e.fotos[0])}" alt="${esc(e.nombre)}" loading="lazy">`;
    const id = 'carrusel-espacio-' + Number(e.id);
    return `
      <div id="${id}" class="carousel slide" data-bs-ride="false">
        <div class="carousel-inner">
          ${e.fotos.map(function (f, i) { return `<div class="carousel-item${i === 0 ? ' active' : ''}"><img class="espacio-foto" src="${esc(f)}" alt="${esc(e.nombre)} ${i + 1}" loading="lazy"></div>`; }).join('')}
        </div>
        <button class="carousel-control-prev" type="button" data-bs-target="#${id}" data-bs-slide="prev"><span class="carousel-control-prev-icon"></span><span class="visually-hidden">Anterior</span></button>
        <button class="carousel-control-next" type="button" data-bs-target="#${id}" data-bs-slide="next"><span class="carousel-control-next-icon"></span><span class="visually-hidden">Siguiente</span></button>
        <span class="espacio-contador"><i class="bi bi-images"></i> ${e.fotos.length}</span>
      </div>`;
  }
  function pintarEspacios(contenedor, lista, columnas) {
    if (!lista.length) { contenedor.innerHTML = '<p class="text-center text-muted">Pronto mostraremos nuestros espacios.</p>'; return; }
    contenedor.innerHTML = lista.map(function (e) {
      return `
        <div class="${columnas}">
          <div class="espacio-card">
            ${fotosEspacio(e)}
            <div class="espacio-body">
              <h5>${esc(e.nombre)}</h5>
              <p>${esc(e.descripcion || '')}</p>
            </div>
          </div>
        </div>`;
    }).join('');
  }
  // Página Espacios: todos. Inicio: 3 de muestra (primero los que tienen fotos).
  const espaciosGrid = document.getElementById('espaciosGrid');
  const inicioEspacios = document.getElementById('inicioEspacios');
  const inicioFoto = document.getElementById('inicioFoto');
  const espaciosPromesa = (espaciosGrid || inicioEspacios || inicioFoto)
    ? fetch('/api/publico/espacios').then(function (r) { return r.json(); }).then(function (l) { return Array.isArray(l) ? l : []; })
    : Promise.resolve([]);
  espaciosPromesa.then(function (lista) {
    if (espaciosGrid) pintarEspacios(espaciosGrid, lista, 'col-md-6 col-lg-3');
    const conFotos = lista.filter(function (e) { return e.fotos && e.fotos.length; });
    if (inicioEspacios) pintarEspacios(inicioEspacios, conFotos.concat(lista.filter(function (e) { return conFotos.indexOf(e) < 0; })).slice(0, 3), 'col-md-4');
  }).catch(function () {
    [espaciosGrid, inicioEspacios].forEach(function (c) { if (c) c.innerHTML = '<p class="text-center text-muted">No se pudieron cargar los espacios.</p>'; });
  });

  // Inicio: videos elegidos en el sistema (Gestión de Tienda → Video del inicio), uno tras otro y con
  // botón de pausa. Sin videos (o si fallan) se ve la portada de Espacios o el logo.
  // Con "reducir movimiento" el video no arranca solo: queda en pausa y se reproduce con el botón.
  if (inicioFoto) {
    Promise.all([
      espaciosPromesa.catch(function () { return []; }),
      fetch('/api/config_web').then(function (r) { return r.json(); }).catch(function () { return {}; })
    ]).then(function (r) { portadaInicio(r[0], Array.isArray(r[1].videos_inicio) ? r[1].videos_inicio : []); });
  }
  function portadaInicio(espacios, videos) {
    const conFoto = espacios.find(function (e) { return e.fotos && e.fotos.length; });
    const foto = conFoto
      ? `<img class="foto" src="${esc(conFoto.fotos[0])}" alt="${esc(conFoto.nombre)}">`
      : '<div class="inicio-foto-vacia"><img src="../assets/logo.png" alt="Girl Fit"></div>';
    const ponerFoto = function () { inicioFoto.classList.remove('vertical'); inicioFoto.innerHTML = foto; };
    const lista = videos.filter(function (v) { return /^video_\d+\.(mp4|webm)$/.test(v); }).map(function (v) { return '/paginaweb/assets/videos/' + v; });
    if (!lista.length) return ponerFoto();

    const quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    inicioFoto.innerHTML = `<video class="foto" muted playsinline preload="metadata"${lista.length === 1 ? ' loop' : ''} aria-label="Video de Girl Fit"></video>
      <button type="button" class="video-control"></button>`;
    const video = inicioFoto.querySelector('video');
    const boton = inicioFoto.querySelector('.video-control');
    if (conFoto) video.poster = conFoto.fotos[0]; // se ve mientras carga
    let actual = 0;
    let fallas = 0;
    const marcar = function () {
      boton.innerHTML = `<i class="bi bi-${video.paused ? 'play' : 'pause'}-fill"></i>`;
      boton.setAttribute('aria-label', video.paused ? 'Reproducir video' : 'Pausar video');
    };
    const cargar = function (i) {
      actual = i;
      video.src = lista[i];
      if (!quieto) video.play().catch(marcar); // si el navegador no deja reproducir solo, queda el botón ▶
    };
    video.addEventListener('play', marcar);
    video.addEventListener('pause', marcar);
    video.addEventListener('ended', function () { if (lista.length > 1) cargar((actual + 1) % lista.length); });
    video.addEventListener('loadedmetadata', function () { inicioFoto.classList.toggle('vertical', video.videoHeight > video.videoWidth); });
    video.addEventListener('error', function () {
      fallas++;
      if (fallas >= lista.length) ponerFoto(); else cargar((actual + 1) % lista.length);
    });
    boton.addEventListener('click', function () { if (video.paused) video.play(); else video.pause(); });
    marcar();
    cargar(0);
  }

  // Inicio: cifras reales del sistema (sedes y entrenadoras activas)
  [['cifraSedes', '/api/publico/sedes'], ['cifraEntrenadoras', '/api/publico/entrenadoras']].forEach(function (c) {
    const el = document.getElementById(c[0]);
    if (!el) return;
    fetch(c[1]).then(function (r) { return r.json(); }).then(function (l) {
      if (!Array.isArray(l)) return;
      if (!l.length) { el.parentElement.remove(); return; } // "0 entrenadoras" no suma: se oculta
      el.textContent = l.length;
      const texto = el.nextElementSibling; // "1 sede" / "3 sedes"
      if (l.length === 1 && texto && texto.dataset.singular) texto.textContent = texto.dataset.singular;
    }).catch(function () {});
  });

  /* ============ RENDER: Locales + mapa GPS ============ */
  function urlGoogleMaps(l) {
    return l.lat !== null && l.lat !== undefined
      ? 'https://www.google.com/maps/dir/?api=1&destination=' + l.lat + ',' + l.lng
      : 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(l.direccion);
  }

  const localesGrid = document.getElementById('localesGrid');
  const mapContainer = document.getElementById('localesMap');
  if (localesGrid || mapContainer) {
    fetch('/api/publico/sedes').then(function (r) { return r.json(); }).then(function (sedes) {
      const locales = (Array.isArray(sedes) ? sedes : []).map(function (x) {
        return { nombre: esc(x.nombre), direccion: esc(x.direccion), horario: esc(x.horario || ''), telefono: esc(x.telefono || ''), lat: x.latitud, lng: x.longitud };
      });
      pintarLocales(locales);
    }).catch(function () { if (localesGrid) localesGrid.innerHTML = '<p class="text-center text-muted">No se pudieron cargar las sedes.</p>'; });
  }

  function pintarLocales(locales) {
  if (localesGrid) {
    localesGrid.innerHTML = locales.map(function (l) {
      return `
        <div class="col-md-6 col-lg-4">
          <div class="local-card">
            <div class="local-icon"><i class="bi bi-geo-alt-fill"></i></div>
            <h5>${l.nombre}</h5>
            <p><i class="bi bi-signpost-2"></i>${l.direccion}</p>
            ${l.horario ? `<p><i class="bi bi-clock"></i>${l.horario}</p>` : ''}
            ${l.telefono ? `<p><i class="bi bi-telephone"></i>${l.telefono}</p>` : ''}
            <a class="btn-como-llegar" href="${urlGoogleMaps(l)}" target="_blank" rel="noopener">
              <i class="bi bi-compass"></i> Cómo llegar
            </a>
          </div>
        </div>
      `;
    }).join('');
  }

  const conMapa = locales.filter(function (l) { return l.lat !== null && l.lat !== undefined; });
  if (mapContainer && typeof L !== 'undefined' && conMapa.length) {
    locales = conMapa;
    const centroLat = locales.reduce(function (acc, l) { return acc + l.lat; }, 0) / locales.length;
    const centroLng = locales.reduce(function (acc, l) { return acc + l.lng; }, 0) / locales.length;

    const mapa = L.map('localesMap', { scrollWheelZoom: false }).setView([centroLat, centroLng], 12);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(mapa);

    const iconoGf = L.divIcon({
      className: 'gf-map-marker',
      html: '<div style="background:linear-gradient(135deg,#ec4899,#be185d);width:34px;height:34px;border-radius:50%;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.4);"><i class="bi bi-geo-alt-fill" style="color:#fff;font-size:16px;"></i></div>',
      iconSize: [34, 34],
      iconAnchor: [17, 34],
      popupAnchor: [0, -30],
    });

    locales.forEach(function (l) {
      L.marker([l.lat, l.lng], { icon: iconoGf })
        .addTo(mapa)
        .bindPopup(
          '<div class="map-popup-title">' + l.nombre + '</div>' +
          '<div class="map-popup-text">' + l.direccion + '<br>' + l.horario + '</div>' +
          '<a class="map-popup-link" href="' + urlGoogleMaps(l) + '" target="_blank" rel="noopener">Cómo llegar →</a>'
        );
    });
  }
  }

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
// 1. Las secciones aparecen suavemente al llegar a ellas (también las tarjetas que se cargan después).
// 2. El menú superior se achica y gana sombra al bajar.
// 3. Botón "volver arriba".
// Con "reducir movimiento" activado en el dispositivo no hay animaciones. Si este script falla,
// todo se ve normal: el contenido solo se oculta cuando <html> tiene la clase "js-aparecer".
(function () {
  const sinMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SELECTOR = '.section-heading, .beneficio, .espacio-card, .trainer-card, .plan-card, .producto-card, .local-card, .inicio-llamado, .inicio-foto, .inicio-subtitulo';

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
          // Las tarjetas de una misma fila aparecen una tras otra
          const columna = el.closest('[class*="col-"]');
          const posicion = columna && columna.parentElement ? Array.prototype.indexOf.call(columna.parentElement.children, columna) : 0;
          el.style.transitionDelay = (posicion % 4) * 90 + 'ms';
          observador.observe(el);
        });
    };
    preparar(document.body);
    // Planes, productos, espacios, entrenadoras y locales llegan del sistema después de cargar la página
    new MutationObserver(function (cambios) {
      cambios.forEach(function (c) { c.addedNodes.forEach(function (n) { if (n.nodeType === 1) preparar(n); }); });
    }).observe(document.body, { childList: true, subtree: true });
  }

  // 2. Menú superior al bajar
  const menu = document.querySelector('.navbar-gf');
  // 3. Volver arriba (en la Tienda va encima del botón del carrito)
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
// El navegador muestra abajo a la izquierda la dirección de cada enlace al pasar el mouse. Los enlaces internos
// pasan su dirección a data-ir y navegan con JavaScript (Enter y Ctrl+clic siguen funcionando). Los externos
// (WhatsApp, redes, Google Maps) se dejan igual. Mismo criterio que el sistema (frontend/js/common.js).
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
