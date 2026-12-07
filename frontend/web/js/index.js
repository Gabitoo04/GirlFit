// Nombre del gimnasio (Configuración → Datos del gimnasio): el servidor lo deja en <meta name="gf-marca">
function marcaWeb() { const m = document.querySelector('meta[name="gf-marca"]'); return (m && m.content) || 'GIRL FIT'; }

/* index.js -> index.html. Requiere script.js antes. */
document.addEventListener('DOMContentLoaded', function () {
  const esc = GF.esc;
  const inicioEspacios = document.getElementById('inicioEspacios');
  const inicioFoto = document.getElementById('inicioFoto');

  /* ============ Espacios de muestra (tarjetas) ============ */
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

  /* ============ Carrusel de la portada ============ */
  const DESTINOS_WEB = { membresias: 'membresias.html', tienda: 'tienda.html', espacios: 'espacios.html', entrenadoras: 'entrenadoras.html', locales: 'locales.html' };
  function diapositivaHTML(d, i) {
    const fondo = !d.src ? '<div class="carrusel-fondo"></div>'
      : d.producto ? `<div class="carrusel-fondo"></div><img class="carrusel-producto" src="${esc(d.src)}" alt=""${i ? ' loading="lazy"' : ''}>`
      : d.ajuste === 'Completa'
        ? `<img class="foto-desenfocada" src="${esc(d.src)}" alt="" aria-hidden="true"${i ? ' loading="lazy"' : ''}><img class="foto completa" src="${esc(d.src)}" alt="${esc(d.titulo || 'Promoción ' + marcaWeb())}"${i ? ' loading="lazy"' : ''}>`
        : `<img class="foto" src="${esc(d.src)}" alt="${esc(d.titulo || d.etiqueta || '')}"${i ? ' loading="lazy"' : ''}${/^\d{1,3}% \d{1,3}%$/.test(d.encuadre || '') ? ` style="object-position:${d.encuadre}"` : ''}>`;
    const boton = d.boton_texto && DESTINOS_WEB[d.boton_destino] ? `<a href="${DESTINOS_WEB[d.boton_destino]}" class="carrusel-boton">${esc(d.boton_texto)}</a>` : '';
    const texto = d.titulo ? `<div class="carrusel-texto"><h3>${esc(d.titulo)}</h3>${d.texto ? `<p>${esc(d.texto)}</p>` : ''}${boton}</div>` : '';
    return `<div class="carousel-item${i === 0 ? ' active' : ''}${d.titulo ? ' con-texto' : ''}${d.producto ? ' con-producto' : ''}">${fondo}${d.etiqueta ? `<span class="carrusel-nombre">${esc(d.etiqueta)}</span>` : ''}${texto}</div>`;
  }
  function carruselInicio(items) {
    const previo = document.getElementById('carruselInicio');
    if (previo && window.bootstrap) { const c = window.bootstrap.Carousel.getInstance(previo); if (c) c.dispose(); }
    const quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const varios = items.length > 1;
    inicioFoto.innerHTML = `
      <div id="carruselInicio" class="carousel slide carousel-fade">
        ${varios ? `<div class="carousel-indicators">${items.map(function (_, i) { return `<button type="button" data-bs-target="#carruselInicio" data-bs-slide-to="${i}"${i === 0 ? ' class="active" aria-current="true"' : ''} aria-label="Diapositiva ${i + 1}"></button>`; }).join('')}</div>` : ''}
        <div class="carousel-inner">${items.map(diapositivaHTML).join('')}</div>
        ${varios ? `<button class="carousel-control-prev" type="button" data-bs-target="#carruselInicio" data-bs-slide="prev"><span class="carousel-control-prev-icon"></span><span class="visually-hidden">Anterior</span></button>
        <button class="carousel-control-next" type="button" data-bs-target="#carruselInicio" data-bs-slide="next"><span class="carousel-control-next-icon"></span><span class="visually-hidden">Siguiente</span></button>` : ''}
      </div>`;
    if (varios && window.bootstrap) {
      window.bootstrap.Carousel.getOrCreateInstance(document.getElementById('carruselInicio'), { interval: quieto ? false : 5500, ride: quieto ? false : 'carousel', pause: 'hover', touch: true });
    }
  }

  function portadaInicio(espacios, videos, diapositivas) {
    const conFoto = espacios.find(function (e) { return e.fotos && e.fotos.length; });
    let items = (diapositivas || []).map(function (d) {
      return { src: d.foto, encuadre: d.encuadre, ajuste: d.ajuste, titulo: d.titulo, texto: d.texto, boton_texto: d.boton_texto, boton_destino: d.boton_destino, producto: d.tipo === 'oferta' && !!d.foto };
    });
    if (!items.length) espacios.forEach(function (e) { (e.fotos || []).forEach(function (f) { if (items.length < 10) items.push({ src: f, etiqueta: e.nombre }); }); });
    const ponerFoto = function () {
      inicioFoto.classList.remove('vertical');
      if (!items.length) { inicioFoto.innerHTML = '<div class="inicio-foto-vacia"><img src="/img/logo-web.png" alt="' + marcaWeb() + '"></div>'; return; }
      carruselInicio(items);
    };
    const lista = videos.filter(function (v) { return /^video_\d+\.(mp4|webm)$/.test(v); }).map(function (v) { return '/paginaweb/assets/videos/' + v; });
    if (!lista.length) return ponerFoto();

    const quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    inicioFoto.innerHTML = `<video class="foto" muted playsinline preload="metadata"${lista.length === 1 ? ' loop' : ''} aria-label="Video de ${marcaWeb()}"></video>
      <button type="button" class="video-control"></button>`;
    const video = inicioFoto.querySelector('video');
    const boton = inicioFoto.querySelector('.video-control');
    if (conFoto) video.poster = conFoto.fotos[0];
    let actual = 0;
    let fallas = 0;
    const marcar = function () {
      boton.innerHTML = `<i class="bi bi-${video.paused ? 'play' : 'pause'}-fill"></i>`;
      boton.setAttribute('aria-label', video.paused ? 'Reproducir video' : 'Pausar video');
    };
    const cargar = function (i) {
      actual = i;
      video.src = lista[i];
      if (!quieto) video.play().catch(marcar);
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

  // areas: null = todo; si no, solo lo que cambió ('espacios' y/o 'portada')
  function cargarEspaciosYPortada(areas) {
    if (!inicioEspacios && !inicioFoto) return;
    const toca = function (a) { return !areas || areas.indexOf(a) >= 0; };
    const espaciosPromesa = fetch('/api/publico/espacios').then(function (r) { return r.json(); }).then(function (l) { return Array.isArray(l) ? l : []; });
    if (inicioEspacios && toca('espacios')) espaciosPromesa.then(function (lista) {
      const conFotos = lista.filter(function (e) { return e.fotos && e.fotos.length; });
      pintarEspacios(inicioEspacios, conFotos.concat(lista.filter(function (e) { return conFotos.indexOf(e) < 0; })).slice(0, 3), 'col-md-4');
    }).catch(function () {
      inicioEspacios.innerHTML = '<p class="text-center text-muted">No se pudieron cargar los espacios.</p>';
    });

    if (inicioFoto && toca('portada')) {
      Promise.all([
        espaciosPromesa.catch(function () { return []; }),
        fetch('/api/config_web').then(function (r) { return r.json(); }).catch(function () { return {}; }),
        fetch('/api/publico/carrusel').then(function (r) { return r.json(); }).catch(function () { return []; })
      ]).then(function (r) { portadaInicio(r[0], Array.isArray(r[1].videos_inicio) ? r[1].videos_inicio : [], Array.isArray(r[2]) ? r[2] : []); });
    }
  }
  cargarEspaciosYPortada(null);

  /* Cifras sedes y entrenadoras activas*/
  function cargarCifras() {
    [['cifraSedes', '/api/publico/sedes'], ['cifraEntrenadoras', '/api/publico/entrenadoras']].forEach(function (c) {
      const el = document.getElementById(c[0]);
      if (!el) return;
      fetch(c[1]).then(function (r) { return r.json(); }).then(function (l) {
        if (!Array.isArray(l)) return;
        el.parentElement.classList.toggle('d-none', !l.length);
        el.textContent = l.length;
        const texto = el.nextElementSibling;
        if (l.length === 1 && texto && texto.dataset.singular) texto.textContent = texto.dataset.singular;
      }).catch(function () {});
    });
  }
  cargarCifras();

  // Tiempo real
  document.addEventListener('gf:actualizado', function (e) {
    const a = e.detail.areas;
    if (a.indexOf('espacios') >= 0 || a.indexOf('portada') >= 0) cargarEspaciosYPortada(a);
    if (a.indexOf('sedes') >= 0 || a.indexOf('entrenadoras') >= 0) cargarCifras();
  });
});