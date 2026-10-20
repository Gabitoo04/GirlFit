/* espacios.js -> páginas con #espaciosFilas. Requiere script.js antes. */
document.addEventListener('DOMContentLoaded', function () {
  const espaciosFilas = document.getElementById('espaciosFilas');
  if (!espaciosFilas) return;
  const esc = GF.esc;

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

  function cargarEspacios() {
    fetch('/api/publico/espacios').then(function (r) { return r.json(); }).then(function (l) {
      pintarFilasEspacios(espaciosFilas, Array.isArray(l) ? l : []);
    }).catch(function () {
      espaciosFilas.innerHTML = '<p class="text-center text-muted">No se pudieron cargar los espacios.</p>';
    });
  }
  cargarEspacios();

  // Tiempo real
  document.addEventListener('gf:actualizado', function (e) {
    if (e.detail.areas.indexOf('espacios') >= 0) cargarEspacios();
  });
});