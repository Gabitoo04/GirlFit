/* espacios.js -> páginas con #espaciosFilas. Requiere script.js antes. */
document.addEventListener('DOMContentLoaded', function () {
  const espaciosFilas = document.getElementById('espaciosFilas');
  if (!espaciosFilas) return;
  const esc = GF.esc;
  const fotosDe = {}; // id del espacio -> { nombre, fotos } para abrirlas en grande

  function pintarFilasEspacios(contenedor, lista) {
    if (!lista.length) { contenedor.innerHTML = '<p class="text-center text-muted py-5">Pronto mostraremos nuestros espacios.</p>'; return; }
    const media = function (e) {
      const fotos = e.fotos || [];
      if (!fotos.length) return `<div class="espacio-fila-icono"><i class="bi ${esc(e.icono || 'bi-stars')}"></i></div>`;
      if (fotos.length === 1) return `<img src="${esc(fotos[0])}" alt="${esc(e.nombre)}" loading="lazy" data-ampliar="${Number(e.id)}" data-foto="0">`;
      const id = 'fila-espacio-' + Number(e.id);
      return `
        <div id="${id}" class="carousel slide carousel-fade h-100">
          <div class="carousel-indicators">${fotos.map(function (_, i) { return `<button type="button" data-bs-target="#${id}" data-bs-slide-to="${i}"${i === 0 ? ' class="active" aria-current="true"' : ''} aria-label="Foto ${i + 1}"></button>`; }).join('')}</div>
          <div class="carousel-inner h-100">${fotos.map(function (f, i) { return `<div class="carousel-item h-100${i === 0 ? ' active' : ''}"><img src="${esc(f)}" alt="${esc(e.nombre)} ${i + 1}" loading="lazy" data-ampliar="${Number(e.id)}" data-foto="${i}"></div>`; }).join('')}</div>
          <button class="carousel-control-prev" type="button" data-bs-target="#${id}" data-bs-slide="prev"><span class="carousel-control-prev-icon"></span><span class="visually-hidden">Anterior</span></button>
          <button class="carousel-control-next" type="button" data-bs-target="#${id}" data-bs-slide="next"><span class="carousel-control-next-icon"></span><span class="visually-hidden">Siguiente</span></button>
        </div>`;
    };
    lista.forEach(function (e) { fotosDe[Number(e.id)] = { nombre: e.nombre, fotos: e.fotos || [] }; });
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

  function cargarEspacios() {
    fetch('/api/publico/espacios').then(function (r) { return r.json(); }).then(function (l) {
      pintarFilasEspacios(espaciosFilas, Array.isArray(l) ? l : []);
    }).catch(function () {
      espaciosFilas.innerHTML = '<p class="text-center text-muted">No se pudieron cargar los espacios.</p>';
    });
  }
  cargarEspacios();

  // Ver en grande: al tocar una foto se abre a pantalla completa (fondo oscuro). Con varias fotos se pasa
  // con las flechas, deslizando el dedo o con las teclas ← →; se cierra con la X, Esc o tocando fuera.
  const visor = document.createElement('div');
  visor.className = 'modal fade visor-fotos';
  visor.tabIndex = -1;
  visor.setAttribute('aria-label', 'Foto en grande');
  visor.innerHTML = '<div class="modal-dialog modal-fullscreen"><div class="modal-content">' +
    '<div class="visor-cabecera"><span class="visor-titulo"></span><span class="visor-contador"></span>' +
    '<button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="Cerrar"></button></div>' +
    '<div class="visor-cuerpo"></div></div></div>';
  document.body.appendChild(visor);
  const modal = bootstrap.Modal.getOrCreateInstance(visor);
  const cuerpo = visor.querySelector('.visor-cuerpo');
  const contador = visor.querySelector('.visor-contador');
  let total = 0;

  function abrirVisor(id, indice) {
    const d = fotosDe[id];
    if (!d || !d.fotos.length) return;
    total = d.fotos.length;
    visor.querySelector('.visor-titulo').textContent = d.nombre;
    contador.textContent = total > 1 ? (indice + 1) + ' / ' + total : '';
    const flechas = total > 1
      ? '<button class="carousel-control-prev" type="button" data-bs-target="#visorCarrusel" data-bs-slide="prev"><span class="carousel-control-prev-icon"></span><span class="visually-hidden">Anterior</span></button>' +
        '<button class="carousel-control-next" type="button" data-bs-target="#visorCarrusel" data-bs-slide="next"><span class="carousel-control-next-icon"></span><span class="visually-hidden">Siguiente</span></button>'
      : '';
    cuerpo.innerHTML = '<div id="visorCarrusel" class="carousel slide" data-bs-touch="true" data-bs-interval="false"><div class="carousel-inner">' +
      d.fotos.map(function (f, i) {
        return '<div class="carousel-item' + (i === indice ? ' active' : '') + '"><img src="' + esc(f) + '" alt="' + esc(d.nombre) + ' ' + (i + 1) + '"></div>';
      }).join('') + '</div>' + flechas + '</div>';
    const carrusel = cuerpo.querySelector('#visorCarrusel');
    bootstrap.Carousel.getOrCreateInstance(carrusel, { interval: false, keyboard: true, touch: true });
    carrusel.addEventListener('slid.bs.carousel', function (ev) { contador.textContent = (ev.to + 1) + ' / ' + total; });
    modal.show();
  }

  espaciosFilas.addEventListener('click', function (ev) {
    const img = ev.target.closest('img[data-ampliar]');
    if (img) abrirVisor(Number(img.dataset.ampliar), Number(img.dataset.foto) || 0);
  });
  // Tocar el fondo (fuera de la foto) también cierra
  cuerpo.addEventListener('click', function (ev) {
    if (ev.target === cuerpo || ev.target.classList.contains('carousel-item')) modal.hide();
  });
  visor.addEventListener('keydown', function (ev) {
    const c = cuerpo.querySelector('#visorCarrusel');
    if (!c || total < 2) return;
    if (ev.key === 'ArrowLeft') bootstrap.Carousel.getOrCreateInstance(c).prev();
    if (ev.key === 'ArrowRight') bootstrap.Carousel.getOrCreateInstance(c).next();
  });
  visor.addEventListener('hidden.bs.modal', function () { cuerpo.innerHTML = ''; });

  // Tiempo real
  document.addEventListener('gf:actualizado', function (e) {
    if (e.detail.areas.indexOf('espacios') >= 0) cargarEspacios();
  });
});