/* entrenadoras.js -> páginas con #entrenadorasGrid. Requiere script.js antes. */
document.addEventListener('DOMContentLoaded', function () {
  const entrenadorasGrid = document.getElementById('entrenadorasGrid');
  if (!entrenadorasGrid) return;
  const esc = GF.esc;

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

  let equipo = [];
  function cargarEntrenadoras() {
    fetch('/api/publico/entrenadoras').then(function (r) { return r.json(); }).then(function (lista) {
      if (!Array.isArray(lista) || !lista.length) { entrenadorasGrid.innerHTML = '<p class="text-center text-muted">Pronto presentaremos a nuestro equipo.</p>'; return; }
      equipo = lista;
      // Título según el equipo: si hay entrenadores hombres, uno neutro
      const titulo = document.querySelector('.page-header-gf h1');
      if (titulo) titulo.textContent = lista.some(function (t) { return t.genero === 'Masculino'; }) ? 'Nuestro equipo de entrenamiento' : 'Entrenadoras certificadas';
      entrenadorasGrid.innerHTML = lista.map(function (t, i) {
        return `
        <div class="col-6 col-md-4 col-lg-3">
          <button type="button" class="trainer-card" data-entrenadora="${i}" aria-label="Ver información de ${esc(t.nombre)}">
            <div class="trainer-photo${t.foto ? '' : ' sin-foto'}">${t.foto ? `<img src="${esc(t.foto)}" alt="${esc(t.nombre)}">` : '<i class="bi bi-person-fill"></i>'}</div>
            <h5>${esc(t.nombre)}</h5>
            <div class="trainer-role">${t.genero === 'Masculino' ? 'Entrenador' : 'Entrenadora'} · ${esc(t.especialidad)}</div>
            <span class="trainer-ver">Ver más <i class="bi bi-arrow-right"></i></span>
          </button>
        </div>`;
      }).join('');
      entrenadorasGrid.querySelectorAll('.trainer-photo img').forEach(marcarRecorte);
    }).catch(function () { entrenadorasGrid.innerHTML = '<p class="text-center text-muted">No se pudo cargar el equipo.</p>'; });
  }
  cargarEntrenadoras();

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
    document.getElementById('modalEntrenadoraRol').textContent = (t.genero === 'Masculino' ? 'Entrenador' : 'Entrenadora') + (t.especialidad ? ' · ' + t.especialidad : '');
    document.getElementById('modalEntrenadoraNombre').textContent = t.nombre;
    document.getElementById('modalEntrenadoraSede').innerHTML = t.sede ? `<i class="bi bi-geo-alt"></i> ${esc(t.sede)}` : '';
    document.getElementById('modalEntrenadoraDesc').textContent = t.descripcion || (t.genero === 'Masculino' ? 'Pronto compartiremos más sobre él.' : 'Pronto compartiremos más sobre ella.');
    window.bootstrap.Modal.getOrCreateInstance(document.getElementById('modalEntrenadora')).show();
  });

  // Tiempo real
  document.addEventListener('gf:actualizado', function (e) {
    const a = e.detail.areas;
    if (a.indexOf('entrenadoras') >= 0 || a.indexOf('sedes') >= 0) cargarEntrenadoras();
  });
});