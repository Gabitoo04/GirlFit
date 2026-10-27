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
  // Cada entrenadora puede atender solo a ciertas membresías (t.membresias vacío = todas). Con la sesión abierta
  // (script.js deja GF.sesion con la membresía vigente de cada cuenta) se marca a quién puede elegir.
  const cuentasQuePueden = function (t) {
    const cuentas = (GF.sesion && GF.sesion.cuentas) || [];
    if (!t.membresias || !t.membresias.length) return cuentas.filter(function (c) { return (c.membresias || []).length; });
    const ids = t.membresias.map(function (m) { return m.id; });
    return cuentas.filter(function (c) { return (c.membresias || []).some(function (id) { return ids.indexOf(id) >= 0; }); });
  };
  const listaMembresias = function (t) { return t.membresias.map(function (m) { return m.nombre; }).join(', '); };
  function sello(t) {
    if (!GF.sesion || !t.membresias) return '';
    if (cuentasQuePueden(t).length) return '<span class="trainer-sello ok"><i class="bi bi-check-circle-fill"></i> Puedes elegirla</span>'.replace('elegirla', t.genero === 'Masculino' ? 'elegirlo' : 'elegirla');
    return `<span class="trainer-sello bloqueada"><i class="bi bi-lock-fill"></i> ${t.membresias.length ? 'Con ' + esc(listaMembresias(t)) : 'Necesitas membresía vigente'}</span>`;
  }
  function pintarSellos() {
    entrenadorasGrid.querySelectorAll('[data-entrenadora]').forEach(function (b) {
      const t = equipo[Number(b.dataset.entrenadora)];
      const lugar = b.querySelector('.trainer-sello-lugar');
      if (t && lugar) lugar.innerHTML = sello(t);
    });
  }
  document.addEventListener('gf:sesion', function () { pintarSellos(); if (elegida) pintarBotonElegir(elegida); });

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
            <div class="trainer-sello-lugar">${sello(t)}</div>
            <span class="trainer-ver">Ver más <i class="bi bi-arrow-right"></i></span>
          </button>
        </div>`;
      }).join('');
      entrenadorasGrid.querySelectorAll('.trainer-photo img').forEach(marcarRecorte);
      // Venía de Mi cuenta (ingresó para elegir): abre la ficha y el formulario de esa entrenadora
      const m = /^#elegir-(\d+)$/.exec(location.hash);
      if (m && !cargarEntrenadoras.abierto) {
        cargarEntrenadoras.abierto = true;
        const i = equipo.findIndex(function (t) { return t.id === Number(m[1]); });
        if (i >= 0) { abrirFicha(equipo[i]); mostrarFormulario(equipo[i]); }
        history.replaceState(null, '', location.pathname);
      }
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
            <div id="modalEntrenadoraElegir" class="entrenadora-elegir"></div>
          </div>
        </div>
      </div>
    </div>`);
  entrenadorasGrid.addEventListener('click', function (e) {
    const boton = e.target.closest('[data-entrenadora]');
    const t = boton && equipo[Number(boton.dataset.entrenadora)];
    if (t) abrirFicha(t);
  });
  function abrirFicha(t) {
    elegida = t;
    pintarBotonElegir(t);
    const foto = document.getElementById('modalEntrenadoraFoto');
    foto.classList.remove('recortada');
    foto.innerHTML = t.foto ? `<img src="${esc(t.foto)}" alt="${esc(t.nombre)}">` : '<i class="bi bi-person-fill"></i>';
    if (t.foto) marcarRecorte(foto.querySelector('img'));
    document.getElementById('modalEntrenadoraRol').textContent = (t.genero === 'Masculino' ? 'Entrenador' : 'Entrenadora') + (t.especialidad ? ' · ' + t.especialidad : '');
    document.getElementById('modalEntrenadoraNombre').textContent = t.nombre;
    document.getElementById('modalEntrenadoraSede').innerHTML = t.sede ? `<i class="bi bi-geo-alt"></i> ${esc(t.sede)}` : '';
    document.getElementById('modalEntrenadoraDesc').textContent = t.descripcion || (t.genero === 'Masculino' ? 'Pronto compartiremos más sobre él.' : 'Pronto compartiremos más sobre ella.');
    window.bootstrap.Modal.getOrCreateInstance(document.getElementById('modalEntrenadora')).show();
  }

  // ---------- Elegir con quién entrenar (necesita haber ingresado a Mi cuenta) ----------
  let elegida = null;
  const caja = document.getElementById('modalEntrenadoraElegir');
  const ella = function (t) { return t.genero === 'Masculino' ? 'él' : 'ella'; };
  async function pedir(url, cuerpo) {
    const r = await fetch(url, cuerpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) } : undefined);
    const d = await r.json().catch(function () { return {}; });
    if (!r.ok) { const e = new Error(d.error || 'No se pudo completar. Intenta de nuevo.'); e.status = r.status; throw e; }
    return d;
  }
  function pintarBotonElegir(t) {
    const restringida = t.membresias && t.membresias.length;
    // Con sesión y sin una membresía que le permita elegirla: se le dice con cuál sí
    if (GF.sesion && !cuentasQuePueden(t).length) {
      caja.innerHTML = `<p class="entrenadora-elegir-nota"><i class="bi bi-lock-fill"></i> ${restringida
        ? `${esc(t.nombre)} entrena a socias con: <strong>${esc(listaMembresias(t))}</strong>. Mejora tu membresía para elegir${t.genero === 'Masculino' ? 'lo' : 'la'} o elige a otra persona del equipo.`
        : 'Para elegir con quién entrenar necesitas una membresía vigente.'}</p>
        <a class="btn-inscribete" href="membresias.html"><i class="bi bi-gem"></i> Ver membresías</a>`;
      return;
    }
    caja.innerHTML = (restringida && !GF.sesion ? `<p class="entrenadora-elegir-nota"><i class="bi bi-gem"></i> Disponible con: ${esc(listaMembresias(t))}</p>` : '') +
      `<button type="button" class="btn-inscribete" data-elegir><i class="bi bi-person-hearts"></i> Quiero entrenar con ${ella(t)}</button>`;
  }
  async function mostrarFormulario(t) {
    caja.innerHTML = '<p class="entrenadora-elegir-nota">Cargando…</p>';
    let cuenta, opciones;
    try {
      [cuenta, opciones] = await Promise.all([pedir('/api/publico/mi-cuenta/sesion'), pedir('/api/publico/mi-cuenta/entrenadora/opciones')]);
      GF.sesion = cuenta;
    } catch (err) {
      caja.innerHTML = err.status === 401
        ? `<p class="entrenadora-elegir-nota">Para elegir a tu ${t.genero === 'Masculino' ? 'entrenador' : 'entrenadora'}, ingresa a Mi cuenta. Si aún no eres socia, primero elige tu membresía.</p>
           <div class="entrenadora-elegir-botones">
             <a class="btn-inscribete" href="mi-cuenta.html?entrenadora=${t.id}"><i class="bi bi-person-circle"></i> Ingresar a Mi cuenta</a>
             <a class="entrenadora-elegir-sec" href="membresias.html">Ver membresías</a>
           </div>`
        : `<p class="entrenadora-elegir-nota error">${esc(err.message)}</p>`;
      return;
    }
    const cuentas = cuentasQuePueden(t);
    if (!cuentas.length) { pintarBotonElegir(t); return; }
    caja.innerHTML = `
      <form class="entrenadora-form" novalidate>
        ${cuentas.length > 1 ? `<label>¿Para quién es?</label><select name="cliente_id">${cuentas.map(function (c) { return `<option value="${c.id}">${esc(c.nombre)}</option>`; }).join('')}</select>` : ''}
        <label>Tu objetivo</label>
        <select name="objetivo" required><option value="">Elige…</option>${opciones.objetivos.map(function (o) { return `<option>${esc(o)}</option>`; }).join('')}</select>
        <label>¿En qué horario prefieres entrenar?</label>
        <select name="horario" required><option value="">Elige…</option>${opciones.horarios.map(function (o) { return `<option>${esc(o)}</option>`; }).join('')}</select>
        <label>Mensaje para ${ella(t)} (opcional)</label>
        <textarea name="mensaje" rows="2" maxlength="300" placeholder="Ej.: tengo una lesión en la rodilla, quiero empezar el lunes…"></textarea>
        <p class="entrenadora-elegir-nota error" data-error></p>
        <button type="submit" class="btn-inscribete"><i class="bi bi-send"></i> Enviar solicitud</button>
      </form>`;
    caja.dataset.cliente = cuentas[0].id;
  }
  caja.addEventListener('click', function (e) {
    if (e.target.closest('[data-elegir]') && elegida) mostrarFormulario(elegida);
  });
  caja.addEventListener('submit', async function (e) {
    e.preventDefault();
    const f = e.target;
    const error = f.querySelector('[data-error]');
    const boton = f.querySelector('button[type=submit]');
    if (!f.objetivo.value || !f.horario.value) { error.textContent = 'Elige tu objetivo y el horario.'; return; }
    boton.disabled = true;
    error.textContent = '';
    try {
      await pedir('/api/publico/mi-cuenta/entrenadora', {
        cliente_id: Number(f.cliente_id ? f.cliente_id.value : caja.dataset.cliente),
        entrenadora_id: elegida.id, objetivo: f.objetivo.value, horario: f.horario.value, mensaje: f.mensaje.value
      });
      caja.innerHTML = `<div class="entrenadora-elegir-ok"><i class="bi bi-check-circle-fill"></i>
        <div><strong>¡Listo! Le enviamos tu solicitud a ${esc(elegida.nombre)}.</strong>
        <p>Te llegará su respuesta por correo y la verás en <a href="mi-cuenta.html">Mi cuenta</a>.</p></div></div>`;
    } catch (err) {
      error.textContent = err.message;
      boton.disabled = false;
    }
  });

  // Tiempo real
  document.addEventListener('gf:actualizado', function (e) {
    const a = e.detail.areas;
    if (a.indexOf('entrenadoras') >= 0 || a.indexOf('sedes') >= 0) cargarEntrenadoras();
  });
});