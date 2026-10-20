// =============================================
// GIRL FIT - Mi perfil (menú del avatar): foto de perfil y asistencia del personal con la cámara
// =============================================
// Se carga solo al abrir "Mi perfil" (menu.js). La foto se sube o se toma con la cámara; si el trabajador lo
// acepta, la cámara de Asistencia Facial lo reconoce con esa foto y marca su entrada y salida.
(function () {
  const esc = (t) => String(t === undefined || t === null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let datos = null, stream = null;

  function cargarSwal() {
    if (window.Swal) return Promise.resolve();
    return new Promise((ok, mal) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/sweetalert2@11';
      s.onload = ok; s.onerror = mal;
      document.head.appendChild(s);
    });
  }

  async function api(metodo, url, cuerpo) {
    const r = await fetch(url, { method: metodo, headers: cuerpo ? { 'Content-Type': 'application/json' } : {}, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'No se pudo completar');
    return d;
  }

  const urlFoto = (d) => (d.tiene_foto ? `/api/mi-perfil/foto/${d.id}?v=${d.foto_version}` : null);

  // El avatar de arriba y lo recordado en la sesión (common.js) quedan al día
  function actualizarAvatar() {
    const foto = urlFoto(datos);
    try {
      const s = JSON.parse(sessionStorage.getItem('girlfit_sesion_menu') || 'null');
      if (s) { s.foto = foto; sessionStorage.setItem('girlfit_sesion_menu', JSON.stringify(s)); }
    } catch (e) { /* sin almacenamiento */ }
    if (window.GF_pintarAvatar) window.GF_pintarAvatar(foto, datos.nombre);
  }

  function estadoFacial() {
    if (!datos.asistencia_facial) return '<span class="text-muted"><i class="fas fa-circle-minus me-1"></i>Desactivado</span>';
    if (datos.vinculado) return '<span class="text-success fw-semibold"><i class="fas fa-check-circle me-1"></i>Listo: la cámara ya te reconoce con tu foto</span>';
    if (!datos.tiene_foto) return '<span class="text-warning fw-semibold"><i class="fas fa-exclamation-triangle me-1"></i>Sube o toma una foto de frente para que la cámara te reconozca</span>';
    return '<span class="text-warning fw-semibold"><i class="fas fa-exclamation-triangle me-1"></i>Tu foto no sirve para reconocerte: usa una de frente, cercana y con buena luz</span>';
  }

  function pintar(aviso) {
    const caja = document.getElementById('mp-cuerpo');
    if (!caja) return;
    const foto = urlFoto(datos);
    caja.innerHTML = `
      <div class="mp-foto">${foto ? `<img src="${esc(foto)}" alt="Tu foto de perfil">` : `<span>${esc(datos.nombre.trim().split(/\s+/).slice(0, 2).map(p => p[0]).join('').toUpperCase())}</span>`}</div>
      <div class="mp-nombre">${esc(datos.nombre)}</div>
      <div class="mp-sub">${esc(datos.perfil)} · ${esc(datos.correo)}</div>
      <div id="mp-camara" class="mp-camara" hidden>
        <video id="mp-video" autoplay muted playsinline></video>
        <div class="mp-botones"><button type="button" class="btn btn-sm btn-gym" data-mp="capturar"><i class="fas fa-camera me-1"></i>Tomar foto</button>
        <button type="button" class="btn btn-sm btn-outline-secondary" data-mp="cerrar-camara">Cancelar</button></div>
      </div>
      <div class="mp-botones" id="mp-acciones">
        <label class="btn btn-sm btn-gym mb-0"><i class="fas fa-upload me-1"></i>Subir foto<input type="file" id="mp-archivo" accept="image/jpeg,image/png,image/webp" hidden></label>
        <button type="button" class="btn btn-sm btn-outline-secondary" data-mp="camara"><i class="fas fa-camera me-1"></i>Usar la cámara</button>
        ${datos.tiene_foto ? '<button type="button" class="btn btn-sm btn-outline-danger" data-mp="quitar"><i class="fas fa-trash me-1"></i>Quitar</button>' : ''}
      </div>
      ${aviso ? `<div class="alert alert-warning py-2 small mt-3 mb-0 text-start">${esc(aviso)}</div>` : ''}
      ${/^entrenador/i.test(datos.perfil || '') ? `<div class="mp-facial">
        <p class="small text-muted mb-0"><i class="fas fa-hand-pointer me-1"></i>Como entrenadora, marcas tu asistencia a mano: en el menú de tu foto, <b>Iniciar mi turno</b> al llegar y <b>Terminar mi turno</b> al irte. La cámara no te registra.</p>
      </div>` : `<div class="mp-facial">
        <div class="form-check form-switch">
          <input class="form-check-input" type="checkbox" role="switch" id="mp-facial" ${datos.asistencia_facial ? 'checked' : ''}>
          <label class="form-check-label fw-semibold" for="mp-facial">Marcar mi asistencia con la cámara</label>
        </div>
        <p class="small text-muted mb-2">La cámara de <b>Asistencia Facial</b> te reconoce con esta foto y registra tu hora de entrada y de salida. Tu foto solo se usa para eso (no para iniciar sesión). Puedes desactivarlo cuando quieras y se borra el patrón de tu rostro (Ley 29733).</p>
        <div class="small" id="mp-estado">${estadoFacial()}</div>
      </div>`}`;
  }

  async function ejecutar(fn) {
    const caja = document.getElementById('mp-cuerpo');
    if (caja) caja.classList.add('mp-cargando');
    try {
      const r = await fn();
      datos = r;
      actualizarAvatar();
      pintar(r.aviso);
    } catch (e) {
      if (window.showToast) showToast(e.message, 'error'); else alert(e.message);
      pintar();
    } finally {
      const c = document.getElementById('mp-cuerpo');
      if (c) c.classList.remove('mp-cargando');
    }
  }

  // La imagen se achica en el navegador antes de subirla (el servidor la deja en 400×400)
  function aDataURL(fuente, ancho, alto) {
    const lado = Math.min(1024, Math.max(ancho, alto));
    const escala = lado / Math.max(ancho, alto);
    const c = document.createElement('canvas');
    c.width = Math.round(ancho * escala); c.height = Math.round(alto * escala);
    c.getContext('2d').drawImage(fuente, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.9);
  }
  function leerArchivo(archivo) {
    return new Promise((ok, mal) => {
      if (!/^image\/(jpeg|png|webp)$/.test(archivo.type)) return mal(new Error('Sube una imagen JPG, PNG o WEBP.'));
      if (archivo.size > 15 * 1024 * 1024) return mal(new Error('La imagen es muy pesada (máximo 15 MB).'));
      const url = URL.createObjectURL(archivo);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); ok(aDataURL(img, img.naturalWidth, img.naturalHeight)); };
      img.onerror = () => { URL.revokeObjectURL(url); mal(new Error('No se pudo leer la imagen.')); };
      img.src = url;
    });
  }

  function apagarCamara() {
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = null;
  }
  async function abrirCamara() {
    let id = null;
    try { id = localStorage.getItem('gf_camara'); } catch (e) { id = null; } // la misma que eligió en el escaneo facial
    const video = { width: { ideal: 1280 }, height: { ideal: 720 } };
    try { stream = await navigator.mediaDevices.getUserMedia({ video: id ? { ...video, deviceId: { exact: id } } : { ...video, facingMode: 'user' } }); }
    catch (e) { stream = await navigator.mediaDevices.getUserMedia({ video: { ...video, facingMode: 'user' } }); }
    document.getElementById('mp-video').srcObject = stream;
    document.getElementById('mp-camara').hidden = false;
    document.getElementById('mp-acciones').hidden = true;
  }

  function enlazar(popup) {
    popup.addEventListener('change', (e) => {
      if (e.target.id === 'mp-archivo' && e.target.files[0]) {
        const archivo = e.target.files[0];
        ejecutar(async () => api('PUT', '/api/mi-perfil/foto', { imagen: await leerArchivo(archivo) }));
      }
      if (e.target.id === 'mp-facial') {
        const acepto = e.target.checked;
        ejecutar(() => api('PUT', '/api/mi-perfil/asistencia-facial', { acepto }));
      }
    });
    popup.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-mp]');
      if (!b) return;
      const accion = b.dataset.mp;
      if (accion === 'camara') {
        try { await abrirCamara(); } catch (err) { if (window.showToast) showToast('No se pudo abrir la cámara: ' + err.message, 'error'); }
      } else if (accion === 'cerrar-camara') {
        apagarCamara(); pintar();
      } else if (accion === 'capturar') {
        const v = document.getElementById('mp-video');
        if (!v.videoWidth) return;
        const imagen = aDataURL(v, v.videoWidth, v.videoHeight);
        apagarCamara();
        ejecutar(() => api('PUT', '/api/mi-perfil/foto', { imagen }));
      } else if (accion === 'quitar') {
        ejecutar(() => api('DELETE', '/api/mi-perfil/foto'));
      }
    });
  }

  window.GF_abrirMiPerfil = async function () {
    try {
      await cargarSwal();
      datos = await api('GET', '/api/mi-perfil');
    } catch (e) {
      if (window.showToast) showToast(e.message, 'error'); else alert(e.message);
      return;
    }
    Swal.fire({
      title: 'Mi perfil',
      html: '<div id="mp-cuerpo" class="mp-cuerpo"></div>',
      showConfirmButton: false,
      showCloseButton: true,
      width: 480,
      didOpen: (popup) => { pintar(); enlazar(popup); },
      willClose: apagarCamara
    });
  };
})();
