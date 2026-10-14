document.addEventListener('DOMContentLoaded', function () {

  /* ============ CARGAR CONFIGURACIÓN WEB (REDES) ============ */
  // Todas las secciones se dibujan con funciones: se vuelven a llamar cuando el sistema avisa un cambio
  // (tiempo real, ver el final de este bloque)
  function cargarContacto() {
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
  }
  cargarContacto();


  // Espacios, entrenadoras y sedes se administran en el sistema (módulos Espacios, Entrenadoras y Sedes).
  // Los planes se cargan del sistema (membresías activas) en compras.js

  /* ============ RENDER: Entrenadoras (desde el sistema) ============ */
  // Tarjetas sin fondo: foto, nombre y especialidad. Al hacer clic se abre una ventana con la foto y su
  // información. Si la foto viene recortada (PNG/WEBP con fondo transparente) se muestra sobre un círculo suave.
  const esc = function (t) { return String(t === undefined || t === null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  // ¿Foto sin fondo? Se miran las dos esquinas de arriba (el centro no, porque la cabeza suele tocar el
  // borde): transparentes = PNG recortado; casi blancas = fondo blanco, que se vuelve transparente
  // rellenando desde los bordes (el blanco de la ropa, rodeado por la persona, no se toca).
  // Luego se recorta el espacio vacío alrededor, para que todas las personas se vean del mismo tamaño.
  // Devuelve la foto procesada (data URL) o null si es una foto normal con fondo.
  const recortes = {};
  function quitarFondo(img) {
    try {
      const escala = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.round(img.naturalWidth * escala), h = Math.round(img.naturalHeight * escala);
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      const datos = ctx.getImageData(0, 0, w, h), d = datos.data;
      const alfa = function (i) { return d[i * 4 + 3]; };
      const blanco = function (i) { return alfa(i) > 20 && Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) > 228; };
      const esquinas = [0, w - 1];
      if (esquinas.every(function (i) { return alfa(i) < 20; })) {
        // ya es transparente
      } else if (esquinas.every(blanco)) {
        const visto = new Uint8Array(w * h), pila = [];
        for (let x = 0; x < w; x++) pila.push(x, (h - 1) * w + x);
        for (let y = 0; y < h; y++) pila.push(y * w, y * w + w - 1);
        while (pila.length) {
          const i = pila.pop();
          if (visto[i] || !blanco(i)) continue;
          visto[i] = 1; d[i * 4 + 3] = 0;
          const x = i % w;
          if (x > 0) pila.push(i - 1);
          if (x < w - 1) pila.push(i + 1);
          if (i >= w) pila.push(i - w);
          if (i < w * (h - 1)) pila.push(i + w);
        }
        ctx.putImageData(datos, 0, 0);
      } else return null;
      // Caja que encierra a la persona
      let x0 = w, y0 = h, x1 = -1, y1 = -1;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (d[(y * w + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      if (x1 < 0) return null;
      const r = document.createElement('canvas');
      r.width = x1 - x0 + 1; r.height = y1 - y0 + 1;
      r.getContext('2d').drawImage(c, x0, y0, r.width, r.height, 0, 0, r.width, r.height);
      return r.toDataURL('image/png');
    } catch (e) { return null; }
  }
  function marcarRecorte(img) {
    const aplicar = function () {
      const original = img.src;
      if (!(original in recortes)) recortes[original] = quitarFondo(img);
      if (!recortes[original]) return;
      img.src = recortes[original];
      img.parentElement.classList.add('recortada');
    };
    if (img.complete && img.naturalWidth) aplicar(); else img.addEventListener('load', aplicar, { once: true });
  }
  const entrenadorasGrid = document.getElementById('entrenadorasGrid');
  let equipo = [];
  function cargarEntrenadoras() {
    if (!entrenadorasGrid) return;
    fetch('/api/publico/entrenadoras').then(function (r) { return r.json(); }).then(function (lista) {
      if (!Array.isArray(lista) || !lista.length) { entrenadorasGrid.innerHTML = '<p class="text-center text-muted">Pronto presentaremos a nuestro equipo.</p>'; return; }
      equipo = lista;
      entrenadorasGrid.innerHTML = lista.map(function (t, i) {
        return `
        <div class="col-6 col-md-4 col-lg-3">
          <button type="button" class="trainer-card" data-entrenadora="${i}" aria-label="Ver información de ${esc(t.nombre)}">
            <div class="trainer-photo${t.foto ? '' : ' sin-foto'}">${t.foto ? `<img src="${esc(t.foto)}" alt="${esc(t.nombre)}">` : '<i class="bi bi-person-fill"></i>'}</div>
            <h5>${esc(t.nombre)}</h5>
            <div class="trainer-role">${esc(t.especialidad)}</div>
            <span class="trainer-ver">Ver más <i class="bi bi-arrow-right"></i></span>
          </button>
        </div>`;
      }).join('');
      entrenadorasGrid.querySelectorAll('.trainer-photo img').forEach(marcarRecorte);
    }).catch(function () { entrenadorasGrid.innerHTML = '<p class="text-center text-muted">No se pudo cargar el equipo.</p>'; });
  }
  cargarEntrenadoras();
  if (entrenadorasGrid) {
    // Ventana con la información (una sola, se llena según la entrenadora elegida)
    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal fade" id="modalEntrenadora" tabindex="-1" aria-labelledby="modalEntrenadoraNombre" aria-hidden="true">
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content entrenadora-modal">
            <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button>
            <div class="trainer-photo entrenadora-modal-foto" id="modalEntrenadoraFoto"></div>
            <div class="entrenadora-modal-cuerpo">
              <div class="trainer-role" id="modalEntrenadoraRol"></div>
              <h3 id="modalEntrenadoraNombre"></h3>
              <p class="entrenadora-modal-sede" id="modalEntrenadoraSede"></p>
              <p class="entrenadora-modal-desc" id="modalEntrenadoraDesc"></p>
              <a href="membresias.html" class="btn-inscribete">Entrena con nosotras</a>
            </div>
          </div>
        </div>
      </div>`);
    entrenadorasGrid.addEventListener('click', function (e) {
      const boton = e.target.closest('[data-entrenadora]');
      const t = boton && equipo[Number(boton.dataset.entrenadora)];
      if (!t) return;
      const foto = document.getElementById('modalEntrenadoraFoto');
      foto.classList.remove('recortada');
      foto.innerHTML = t.foto ? `<img src="${esc(t.foto)}" alt="${esc(t.nombre)}">` : '<i class="bi bi-person-fill"></i>';
      if (t.foto) marcarRecorte(foto.querySelector('img'));
      document.getElementById('modalEntrenadoraRol').textContent = t.especialidad || '';
      document.getElementById('modalEntrenadoraNombre').textContent = t.nombre;
      document.getElementById('modalEntrenadoraSede').innerHTML = t.sede ? `<i class="bi bi-geo-alt"></i> ${esc(t.sede)}` : '';
      document.getElementById('modalEntrenadoraDesc').textContent = t.descripcion || 'Pronto compartiremos más sobre ella.';
      window.bootstrap.Modal.getOrCreateInstance(document.getElementById('modalEntrenadora')).show();
    });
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
  // Página Espacios: cada espacio a todo el ancho, foto en una mitad y descripción en la otra, alternando
  // lados (como la escalera). Con varias fotos, su mitad es un carrusel (sin avance automático).
  function pintarFilasEspacios(contenedor, lista) {
    if (!lista.length) { contenedor.innerHTML = '<p class="text-center text-muted py-5">Pronto mostraremos nuestros espacios.</p>'; return; }
    const media = function (e) {
      const fotos = e.fotos || [];
      if (!fotos.length) return `<div class="espacio-fila-icono"><i class="bi ${esc(e.icono || 'bi-stars')}"></i></div>`;
      if (fotos.length === 1) return `<img src="${esc(fotos[0])}" alt="${esc(e.nombre)}" loading="lazy">`;
      const id = 'fila-espacio-' + Number(e.id);
      return `
        <div id="${id}" class="carousel slide carousel-fade h-100">
          <div class="carousel-indicators">${fotos.map(function (_, i) { return `<button type="button" data-bs-target="#${id}" data-bs-slide-to="${i}"${i === 0 ? ' class="active" aria-current="true"' : ''} aria-label="Foto ${i + 1}"></button>`; }).join('')}</div>
          <div class="carousel-inner h-100">${fotos.map(function (f, i) { return `<div class="carousel-item h-100${i === 0 ? ' active' : ''}"><img src="${esc(f)}" alt="${esc(e.nombre)} ${i + 1}" loading="lazy"></div>`; }).join('')}</div>
          <button class="carousel-control-prev" type="button" data-bs-target="#${id}" data-bs-slide="prev"><span class="carousel-control-prev-icon"></span><span class="visually-hidden">Anterior</span></button>
          <button class="carousel-control-next" type="button" data-bs-target="#${id}" data-bs-slide="next"><span class="carousel-control-next-icon"></span><span class="visually-hidden">Siguiente</span></button>
        </div>`;
    };
    contenedor.innerHTML = lista.map(function (e, i) {
      const n = (e.fotos || []).length;
      return `
        <article class="espacio-fila${i % 2 ? ' invertida' : ''}">
          <div class="espacio-fila-media">${media(e)}</div>
          <div class="espacio-fila-texto">
            <span class="espacio-fila-num">${String(i + 1).padStart(2, '0')}</span>
            <h2>${esc(e.nombre)}</h2>
            <p>${esc(e.descripcion || '')}</p>
            ${e.sede ? `<span class="espacio-fila-fotos"><i class="bi bi-geo-alt"></i> ${esc(e.sede)}</span> ` : ''}${n > 1 ? `<span class="espacio-fila-fotos"><i class="bi bi-images"></i> ${n} fotos</span>` : ''}
          </div>
        </article>`;
    }).join('');
  }
  // Página Espacios: todos en filas. Inicio: 3 de muestra (primero los que tienen fotos).
  const espaciosFilas = document.getElementById('espaciosFilas');
  const inicioEspacios = document.getElementById('inicioEspacios');
  const inicioFoto = document.getElementById('inicioFoto');
  // areas: null = todo; si no, solo lo que cambió ('espacios' y/o 'portada')
  function cargarEspaciosYPortada(areas) {
  const toca = function (a) { return !areas || areas.indexOf(a) >= 0; };
  const espaciosPromesa = (espaciosFilas || inicioEspacios || inicioFoto)
    ? fetch('/api/publico/espacios').then(function (r) { return r.json(); }).then(function (l) { return Array.isArray(l) ? l : []; })
    : Promise.resolve([]);
  if (toca('espacios')) espaciosPromesa.then(function (lista) {
    if (espaciosFilas) pintarFilasEspacios(espaciosFilas, lista);
    const conFotos = lista.filter(function (e) { return e.fotos && e.fotos.length; });
    if (inicioEspacios) pintarEspacios(inicioEspacios, conFotos.concat(lista.filter(function (e) { return conFotos.indexOf(e) < 0; })).slice(0, 3), 'col-md-4');
  }).catch(function () {
    [espaciosFilas, inicioEspacios].forEach(function (c) { if (c) c.innerHTML = '<p class="text-center text-muted">No se pudieron cargar los espacios.</p>'; });
  });

  // Inicio: videos elegidos en el sistema (Gestión de Tienda → Video del inicio), uno tras otro y con
  // botón de pausa. Sin videos (o si fallan) se ve la portada de Espacios o el logo.
  // Con "reducir movimiento" el video no arranca solo: queda en pausa y se reproduce con el botón.
  if (inicioFoto && toca('portada')) {
    Promise.all([
      espaciosPromesa.catch(function () { return []; }),
      fetch('/api/config_web').then(function (r) { return r.json(); }).catch(function () { return {}; }),
      fetch('/api/publico/carrusel').then(function (r) { return r.json(); }).catch(function () { return []; })
    ]).then(function (r) { portadaInicio(r[0], Array.isArray(r[1].videos_inicio) ? r[1].videos_inicio : [], Array.isArray(r[2]) ? r[2] : []); });
  }
  }
  cargarEspaciosYPortada(null);
  // Carrusel de la portada: avanza solo y despacio (5,5 s), se pausa con el mouse encima, con flechas y
  // puntos. Con "reducir movimiento" no avanza solo (se cambia con las flechas).
  // items: { src, etiqueta, titulo, texto, boton_texto, boton_destino, producto }
  //   - diapositivas del sistema (Carrusel del inicio): título, texto y botón sobre la foto
  //   - ofertas de productos: el producto sobre un fondo de color (no es una foto de ambiente)
  //   - fotos de Espacios: solo la foto con el nombre del espacio
  const DESTINOS_WEB = { membresias: 'membresias.html', tienda: 'tienda.html', espacios: 'espacios.html', entrenadoras: 'entrenadoras.html', locales: 'locales.html' };
  function diapositivaHTML(d, i) {
    const fondo = !d.src ? '<div class="carrusel-fondo"></div>'
      : d.producto ? `<div class="carrusel-fondo"></div><img class="carrusel-producto" src="${esc(d.src)}" alt=""${i ? ' loading="lazy"' : ''}>`
      : d.ajuste === 'Completa' // banner o foto vertical: entera, sobre la misma imagen desenfocada
        ? `<img class="foto-desenfocada" src="${esc(d.src)}" alt="" aria-hidden="true"${i ? ' loading="lazy"' : ''}><img class="foto completa" src="${esc(d.src)}" alt="${esc(d.titulo || 'Promoción Girl Fit')}"${i ? ' loading="lazy"' : ''}>`
        : `<img class="foto" src="${esc(d.src)}" alt="${esc(d.titulo || d.etiqueta || '')}"${i ? ' loading="lazy"' : ''}${/^\d{1,3}% \d{1,3}%$/.test(d.encuadre || '') ? ` style="object-position:${d.encuadre}"` : ''}>`; // encuadre elegido en el sistema
    const boton = d.boton_texto && DESTINOS_WEB[d.boton_destino] ? `<a href="${DESTINOS_WEB[d.boton_destino]}" class="carrusel-boton">${esc(d.boton_texto)}</a>` : '';
    const texto = d.titulo ? `<div class="carrusel-texto"><h3>${esc(d.titulo)}</h3>${d.texto ? `<p>${esc(d.texto)}</p>` : ''}${boton}</div>` : '';
    return `<div class="carousel-item${i === 0 ? ' active' : ''}${d.titulo ? ' con-texto' : ''}${d.producto ? ' con-producto' : ''}">${fondo}${d.etiqueta ? `<span class="carrusel-nombre">${esc(d.etiqueta)}</span>` : ''}${texto}</div>`;
  }
  function carruselInicio(items) {
    // Al redibujar (cambio en tiempo real) se libera el carrusel anterior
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
    // Prioridad: diapositivas del sistema (promociones, frases y ofertas); si no hay, las fotos de Espacios (máx. 10)
    let items = (diapositivas || []).map(function (d) {
      return { src: d.foto, encuadre: d.encuadre, ajuste: d.ajuste, titulo: d.titulo, texto: d.texto, boton_texto: d.boton_texto, boton_destino: d.boton_destino, producto: d.tipo === 'oferta' && !!d.foto };
    });
    if (!items.length) espacios.forEach(function (e) { (e.fotos || []).forEach(function (f) { if (items.length < 10) items.push({ src: f, etiqueta: e.nombre }); }); });
    const ponerFoto = function () {
      inicioFoto.classList.remove('vertical');
      if (!items.length) { inicioFoto.innerHTML = '<div class="inicio-foto-vacia"><img src="../assets/logo.png" alt="Girl Fit"></div>'; return; }
      carruselInicio(items);
    };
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
  function cargarCifras() {
  [['cifraSedes', '/api/publico/sedes'], ['cifraEntrenadoras', '/api/publico/entrenadoras']].forEach(function (c) {
    const el = document.getElementById(c[0]);
    if (!el) return;
    fetch(c[1]).then(function (r) { return r.json(); }).then(function (l) {
      if (!Array.isArray(l)) return;
      el.parentElement.classList.toggle('d-none', !l.length); // "0 entrenadoras" no suma: se oculta
      el.textContent = l.length;
      const texto = el.nextElementSibling; // "1 sede" / "3 sedes"
      if (l.length === 1 && texto && texto.dataset.singular) texto.textContent = texto.dataset.singular;
    }).catch(function () {});
  });
  }
  cargarCifras();

  /* ============ RENDER: Locales + mapa GPS ============ */
  function urlGoogleMaps(l) {
    return l.lat !== null && l.lat !== undefined
      ? 'https://www.google.com/maps/dir/?api=1&destination=' + l.lat + ',' + l.lng
      : 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(l.direccion);
  }

  const localesGrid = document.getElementById('localesGrid');
  const mapContainer = document.getElementById('localesMap');
  let mapa = null;
  function cargarLocales() {
    if (!localesGrid && !mapContainer) return;
    fetch('/api/publico/sedes').then(function (r) { return r.json(); }).then(function (sedes) {
      const locales = (Array.isArray(sedes) ? sedes : []).map(function (x) {
        return { nombre: esc(x.nombre), direccion: esc(x.direccion), horario: esc(x.horario || ''), telefono: esc(x.telefono || ''), lat: x.latitud, lng: x.longitud };
      });
      pintarLocales(locales);
    }).catch(function () { if (localesGrid) localesGrid.innerHTML = '<p class="text-center text-muted">No se pudieron cargar las sedes.</p>'; });
  }
  cargarLocales();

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
  if (mapa) { mapa.remove(); mapa = null; } // al redibujar, el mapa anterior se reemplaza
  if (mapContainer && typeof L !== 'undefined' && conMapa.length) {
    locales = conMapa;
    const centroLat = locales.reduce(function (acc, l) { return acc + l.lat; }, 0) / locales.length;
    const centroLng = locales.reduce(function (acc, l) { return acc + l.lng; }, 0) / locales.length;

    mapa = L.map('localesMap', { scrollWheelZoom: false }).setView([centroLat, centroLng], 12);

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

  /* ============ TIEMPO REAL: los cambios del sistema aparecen sin recargar ============ */
  // El servidor avisa qué áreas cambiaron (backend/src/sockets/web.js) y aquí se redibujan solo esas.
  // Planes y productos los dibuja compras.js, y los textos legales legal.js: se les avisa con el evento
  // "gf:actualizado". Si la conexión se corta (servidor reiniciado), al volver se actualiza todo.
  const TODAS = ['contacto', 'entrenadoras', 'espacios', 'portada', 'sedes', 'planes', 'productos', 'legal'];
  function actualizar(areas) {
    const toca = function (a) { return areas.indexOf(a) >= 0; };
    if (toca('contacto')) cargarContacto();
    if (toca('entrenadoras') || toca('sedes')) cargarEntrenadoras();
    if (toca('espacios') || toca('portada')) cargarEspaciosYPortada(areas);
    if (toca('sedes')) cargarLocales();
    if (toca('sedes') || toca('entrenadoras')) cargarCifras();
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
    const s = document.createElement('script'); // cliente de socket.io: lo sirve el mismo servidor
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
// 1. Las secciones aparecen suavemente al llegar a ellas (también las tarjetas que se cargan después).
// 2. El menú superior se achica y gana sombra al bajar.
// 3. Botón "volver arriba".
// Con "reducir movimiento" activado en el dispositivo no hay animaciones. Si este script falla,
// todo se ve normal: el contenido solo se oculta cuando <html> tiene la clase "js-aparecer".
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

// =============================================
// Campos de texto que solo aceptan ciertos caracteres: <input data-solo="...">
//   digitos   -> solo números (códigos, RUC, celular, CVV)
//   documento -> letras y números sin espacios ni signos (DNI o carné de extranjería), en mayúsculas
//   telefono  -> números, espacios, guiones y "+" (teléfonos fijos o con +51)
//   decimal   -> monto con punto y hasta 2 decimales (sin "e", signos ni negativos)
// Se aplica al escribir, pegar o autocompletar, también en ventanas que se crean después (SweetAlert).
// El servidor vuelve a validar siempre.
// =============================================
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
