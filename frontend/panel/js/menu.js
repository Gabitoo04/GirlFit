// =============================================
// GIRL FIT - Menú lateral (único para todas las pantallas)
// =============================================
// Cada vista solo tiene <div class="sidebar"></div> seguido de este script: el menú se dibuja de inmediato
// (antes de que se pinte el resto de la página). common.js oculta luego los módulos que el perfil no tiene
// (permisos de la BD: perfiles → perfil_opciones → opciones) y los grupos que quedan vacíos.
// Cada grupo es un acordeón: se abre el de la pantalla actual (o el último que abrió la usuaria) y, al abrir
// otro, el anterior se cierra; así el menú queda corto. En el modo "solo íconos" se ven todos los íconos.
(function () {
  const GRUPOS = [
    [null, null, [['dashboard', 'fa-tachometer-alt', 'Dashboard']]],
    ['Clientas', 'fa-users', [
      ['inscripcion', 'fa-file-signature', 'Inscripción'], ['clientes', 'fa-user-friends', 'Clientes'],
      ['membresias', 'fa-id-card', 'Membresías'], ['asistencia_live', 'fa-camera', 'Asistencia Facial'],
      ['asistencias', 'fa-clipboard-check', 'Asistencias'], ['rutinas', 'fa-dumbbell', 'Rutinas'],
      ['clases', 'fa-calendar-alt', 'Clases']]],
    ['Ventas y Caja', 'fa-cash-register', [
      ['pagos', 'fa-money-bill-wave', 'Pagos'], ['productos', 'fa-box', 'Productos'],
      ['historial_ventas', 'fa-receipt', 'Historial Ventas'], ['caja', 'fa-cash-register', 'Cierre de Caja']]],
    ['Página Web', 'fa-globe', [
      ['carrusel', 'fa-photo-film', 'Carrusel del inicio'],
      ['gestion_tienda', 'fa-store', 'Gestión de Tienda'], ['sedes', 'fa-map-marker-alt', 'Sedes'],
      ['entrenadoras', 'fa-user-tie', 'Entrenadoras'], ['espacios', 'fa-images', 'Espacios']]],
    ['Control', 'fa-chart-pie', [['reportes', 'fa-chart-line', 'Reportes'], ['auditoria', 'fa-shield-alt', 'Auditoría'], ['reclamaciones', 'fa-book', 'Libro de Reclamaciones']]],
    ['Sistema', 'fa-cogs', [['usuarios', 'fa-users', 'Usuarios'], ['perfiles', 'fa-id-badge', 'Perfiles'], ['configuracion', 'fa-cog', 'Configuración']]]
  ];

  const sidebar = document.querySelector('.sidebar');
  // Dentro del panel React el menú ya está afuera (tema.js -> "embebido"): no se dibuja otro
  if (!sidebar || document.documentElement.classList.contains('embebido')) return;
  const actual = (location.pathname.split('/').pop() || 'dashboard').replace(/\.html$/, '').toLowerCase();

  let html = `
    <a href="dashboard" class="logo-link" style="display:block; text-align:center;"><img src="/img/logo.png" alt="Logo GIRL FIT" class="logo-sidebar"></a>
    <a href="/paginaweb/pages/index.html" target="_blank" class="ver-web fw-bold mb-2"><i class="fas fa-arrow-up-right-from-square me-2"></i> Ver Web</a>`;
  // Módulos permitidos recordados en la pestaña (common.js los guarda al validar la sesión): el menú se arma
  // ya filtrado y no "salta" al cambiar de módulo. Sin datos (primera carga) se dibuja completo y common.js filtra.
  let permitidos = null;
  try { const s = JSON.parse(sessionStorage.getItem('girlfit_sesion_menu') || 'null'); permitidos = s && Array.isArray(s.opciones) ? s.opciones : null; } catch (e) { permitidos = null; }
  // Grupo abierto: el de la pantalla actual; si la pantalla no está en un grupo, el último que se abrió
  let guardado = null;
  try { guardado = localStorage.getItem('girlfit_menu_grupo'); } catch (e) { guardado = null; }
  const grupoActual = (GRUPOS.find(([titulo, , todos]) => titulo && todos.some(([ruta]) => ruta === actual)) || [])[0];
  const abierto = grupoActual || guardado;
  const enlace = ([ruta, icono, texto]) => `<a href="${ruta}" class="${ruta === actual ? 'active' : ''}"><i class="fas ${icono} me-2"></i> ${texto}</a>`;
  for (const [titulo, iconoGrupo, todos] of GRUPOS) {
    const modulos = permitidos ? todos.filter(([ruta]) => permitidos.includes(ruta)) : todos;
    if (!modulos.length) continue;
    if (!titulo) { html += modulos.map(enlace).join(''); continue; }
    const abrir = titulo === abierto;
    // El grupo de la pantalla actual queda marcado aunque se cierre (se sabe en qué sección se está)
    const enEste = titulo === grupoActual;
    html += `<div class="menu-grupo${abrir ? ' abierto' : ''}${enEste ? ' actual' : ''}" data-grupo="${titulo}"${enEste ? ' title="Estás en esta sección"' : ''}>
        <button type="button" class="menu-grupo-titulo text-uppercase" aria-expanded="${abrir}"><i class="fas ${iconoGrupo}"></i><span>${titulo}</span><i class="fas fa-chevron-down menu-grupo-flecha"></i></button>
        <div class="menu-grupo-items"><div>${modulos.map(enlace).join('')}</div></div>
      </div>`;
  }
  // "Cerrar sesión" está en el menú del avatar (arriba a la derecha)
  // Modo del menú (escritorio): fijo, solo íconos u oculto (common.js -> cambiarModoMenu)
  html += `<div class="menu-modos" role="group" aria-label="Modo del menú">
      <button type="button" data-modo="fijo" data-on-click="cambiarModoMenu" data-args='["fijo"]' title="Menú fijo"><i class="fas fa-thumbtack"></i></button>
      <button type="button" data-modo="iconos" data-on-click="cambiarModoMenu" data-args='["iconos"]' title="Solo íconos"><i class="fas fa-bars"></i></button>
      <button type="button" data-modo="oculto" data-on-click="cambiarModoMenu" data-args='["oculto"]' title="Ocultar (aparece al acercar el mouse a la izquierda)"><i class="fas fa-eye-slash"></i></button>
    </div>`;
  sidebar.innerHTML = html;

  // Acordeón: abrir un grupo cierra el anterior (se recuerda el último abierto)
  sidebar.addEventListener('click', (e) => {
    const boton = e.target.closest('.menu-grupo-titulo');
    if (!boton) return;
    const grupo = boton.parentElement;
    const abrir = !grupo.classList.contains('abierto');
    sidebar.querySelectorAll('.menu-grupo.abierto').forEach(g => {
      g.classList.remove('abierto');
      g.querySelector('.menu-grupo-titulo').setAttribute('aria-expanded', 'false');
    });
    if (abrir) {
      grupo.classList.add('abierto');
      boton.setAttribute('aria-expanded', 'true');
    }
    try { localStorage.setItem('girlfit_menu_grupo', abrir ? grupo.dataset.grupo : ''); } catch (err) { /* sin almacenamiento */ }
  });

  // Precarga: al pasar el mouse (o tocar) un módulo, el navegador adelanta su descarga y el cambio es casi inmediato
  const precargados = new Set();
  const precargar = (e) => {
    const a = e.target.closest && e.target.closest('a[data-ir], a[href]');
    const href = a && (a.dataset.ir || a.getAttribute('href')); // data-ir: enlace sin ruta visible (common.js)
    if (!href || href === '#' || href.startsWith('http') || href.startsWith('/paginaweb') || precargados.has(href) || a.classList.contains('active')) return;
    precargados.add(href);
    const link = document.createElement('link');
    link.rel = 'prefetch';
    link.href = href;
    document.head.appendChild(link);
  };
  sidebar.addEventListener('mouseover', precargar);
  sidebar.addEventListener('touchstart', precargar, { passive: true });

  // Mantener la posición del menú al cambiar de pantalla
  const scroll = sessionStorage.getItem('sidebarScrollTop');
  if (scroll) sidebar.scrollTop = parseInt(scroll, 10);
})();

// =============================================
// Menú del avatar (arriba a la derecha): Mi perfil y Cerrar sesión
// =============================================
// La foto viene de /api/session (common.js la recuerda en sessionStorage para que no parpadee). Sin foto se
// muestran las iniciales. "Mi perfil" (js/miPerfil.js) se carga solo al abrirlo.
window.GF_pintarAvatar = function (foto, nombre) {
  const iniciales = String(nombre || '').trim().split(/\s+/).slice(0, 2).map(p => p[0] || '').join('').toUpperCase() || '?';
  document.querySelectorAll('.gf-usuario .gf-avatar').forEach(el => { // solo el del menú propio (no las listas de personal)
    el.innerHTML = foto ? `<img src="${escaparAtributo(foto)}" alt="">` : `<span>${escaparAtributo(iniciales)}</span>`;
  });
};
function escaparAtributo(t) {
  return String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
document.addEventListener('DOMContentLoaded', () => {
  const widget = `
    <div class="gf-usuario">
      <button type="button" class="gf-usuario-btn" aria-haspopup="menu" aria-expanded="false" title="Mi cuenta">
        <span class="gf-usuario-texto"><span class="user-display-name">&nbsp;</span><span class="user-display-profile">&nbsp;</span></span>
        <span class="gf-avatar" aria-hidden="true"></span>
        <i class="fas fa-chevron-down gf-usuario-flecha" aria-hidden="true"></i>
      </button>
      <div class="gf-usuario-menu" role="menu" hidden>
        <div class="gf-usuario-cabecera">
          <span class="gf-avatar grande" aria-hidden="true"></span>
          <div><strong class="user-display-name"></strong><small class="user-display-profile"></small></div>
        </div>
        <div class="gf-usuario-turno" hidden></div>
        <button type="button" role="menuitem" data-gf-usuario="iniciar" hidden><i class="fas fa-sign-in-alt"></i> Iniciar mi turno</button>
        <button type="button" role="menuitem" data-gf-usuario="turno" hidden><i class="fas fa-door-open"></i> Terminar mi turno</button>
        <button type="button" role="menuitem" data-gf-usuario="perfil"><i class="fas fa-user-circle"></i> Mi perfil</button>
        <div class="gf-usuario-linea"></div>
        <button type="button" role="menuitem" class="salir" data-gf-usuario="salir"><i class="fas fa-sign-out-alt"></i> Cerrar sesión</button>
      </div>
    </div>`;
  const viejo = document.querySelector('.user-top-widget');
  if (viejo) viejo.outerHTML = widget;
  else {
    const fila = document.querySelector('.content > .d-flex.justify-content-between');
    if (!fila) return;
    fila.insertAdjacentHTML('beforeend', `<div class="d-flex align-items-center gap-4">${widget}</div>`);
  }
  let s = null;
  try { s = JSON.parse(sessionStorage.getItem('girlfit_sesion_menu') || 'null'); } catch (e) { s = null; }
  if (s) {
    document.querySelectorAll('.gf-usuario .user-display-name').forEach(el => { el.textContent = s.nombre || ''; });
    document.querySelectorAll('.gf-usuario .user-display-profile').forEach(el => { el.textContent = s.perfil || ''; });
  }
  window.GF_pintarAvatar(s && s.foto, s && s.nombre);

  // Centro de notificaciones (campana a la izquierda de la foto)
  const sn = document.createElement('script');
  sn.src = '/js/notificaciones.js?v=20261020p';
  document.body.appendChild(sn);

  const caja = document.querySelector('.gf-usuario');
  const boton = caja.querySelector('.gf-usuario-btn');
  const menu = caja.querySelector('.gf-usuario-menu');
  // Turno de hoy (asistencia del personal): la entrada la marca la cámara o, si no la usa (las entrenadoras),
  // "Iniciar mi turno"; la salida, "Terminar mi turno" o al cerrar sesión
  const horas = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);
  const pedirTurno = () => fetch('/api/mi-perfil/turno').then(r => (r.ok ? r.json() : null)).catch(() => null);
  const pintarTurno = (t) => {
    const caja = menu.querySelector('.gf-usuario-turno');
    const item = menu.querySelector('[data-gf-usuario="turno"]');
    caja.hidden = !t || (!t.abierto && !t.minutos_hoy);
    item.hidden = !t || !t.abierto;
    menu.querySelector('[data-gf-usuario="iniciar"]').hidden = !t || t.abierto || !t.manual;
    if (t) caja.innerHTML = t.abierto
      ? `<i class="fas fa-circle"></i> En turno desde las ${escaparAtributo(t.desde)} · hoy ${horas(t.minutos_hoy)}`
      : `<i class="far fa-circle"></i> Hoy trabajaste ${horas(t.minutos_hoy)}`;
    caja.classList.toggle('activo', !!(t && t.abierto));
  };
  const cargarSwal = () => (window.Swal ? Promise.resolve() : new Promise((ok, mal) => {
    const sc = document.createElement('script');
    sc.src = 'https://cdn.jsdelivr.net/npm/sweetalert2@11';
    sc.onload = ok; sc.onerror = mal;
    document.head.appendChild(sc);
  }));
  const terminarTurno = async () => {
    const r = await fetch('/api/mi-perfil/turno/terminar', { method: 'POST' });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'No se pudo marcar la salida');
    return d;
  };
  const abrir = (si) => {
    menu.hidden = !si;
    boton.setAttribute('aria-expanded', String(si));
    caja.classList.toggle('abierto', si);
    if (si) {
      menu.querySelector('[role=menuitem]:not([hidden])').focus();
      pedirTurno().then(pintarTurno);
    }
  };
  boton.addEventListener('click', () => abrir(menu.hidden));
  document.addEventListener('click', (e) => { if (!menu.hidden && !caja.contains(e.target)) abrir(false); });
  caja.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !menu.hidden) { abrir(false); boton.focus(); }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !menu.hidden) {
      const items = [...menu.querySelectorAll('[role=menuitem]')];
      const i = items.indexOf(document.activeElement);
      items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
      e.preventDefault();
    }
  });
  menu.addEventListener('click', (e) => {
    const b = e.target.closest('[data-gf-usuario]');
    if (!b) return;
    abrir(false);
    if (b.dataset.gfUsuario === 'iniciar') {
      fetch('/api/mi-perfil/turno/iniciar', { method: 'POST' })
        .then(async (r) => ({ ok: r.ok, d: await r.json().catch(() => ({})) }))
        .then(async ({ ok, d }) => {
          await cargarSwal();
          if (ok) Swal.fire({ icon: 'success', title: 'Turno iniciado', text: `Entrada registrada a las ${d.hora}. ¡Buen turno!`, timer: 3000 });
          else Swal.fire('No se pudo', d.error || 'No se pudo iniciar el turno', 'error');
        }).catch(() => {});
      return;
    }
    if (b.dataset.gfUsuario === 'turno') {
      cargarSwal().then(() => Swal.fire({
        title: '¿Terminar tu turno?', text: 'Se registra tu hora de salida de hoy.', icon: 'question',
        showCancelButton: true, confirmButtonText: 'Sí, terminar turno', cancelButtonText: 'Cancelar'
      })).then(async (r) => {
        if (!r || !r.isConfirmed) return;
        try {
          const t = await terminarTurno();
          Swal.fire({ icon: 'success', title: 'Turno terminado', text: `De ${t.desde} a ${t.hasta} (${horas(t.minutos)}). ¡Hasta pronto!`, timer: 3500 });
        } catch (err) { Swal.fire('No se pudo', err.message, 'error'); }
      }).catch(() => {});
      return;
    }
    if (b.dataset.gfUsuario === 'salir') {
      // Con el turno abierto, pregunta si también termina el turno
      pedirTurno().then(async (t) => {
        if (!t || !t.abierto) return handleLogout();
        try { await cargarSwal(); } catch (e) { return handleLogout(); }
        const r = await Swal.fire({
          title: '¿Terminas tu turno?', html: `Estás en turno desde las <b>${escaparAtributo(t.desde)}</b>.`, icon: 'question',
          showDenyButton: true, showCancelButton: true,
          confirmButtonText: 'Marcar salida y cerrar sesión', denyButtonText: 'Solo cerrar sesión', cancelButtonText: 'Cancelar'
        });
        if (r.isConfirmed) { try { await terminarTurno(); } catch (e) { /* igual cierra sesión */ } }
        if (r.isConfirmed || r.isDenied) handleLogout();
      });
      return;
    }
    if (window.GF_abrirMiPerfil) return window.GF_abrirMiPerfil();
    const sc = document.createElement('script');
    sc.src = '/js/miPerfil.js?v=20261021t';
    sc.onload = () => window.GF_abrirMiPerfil && window.GF_abrirMiPerfil();
    document.body.appendChild(sc);
  });
});
