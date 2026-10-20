// =============================================
// GIRL FIT - Centro de notificaciones (campana junto a la foto, en todas las pantallas del panel)
// =============================================
// Muestra los avisos de los módulos que el usuario puede usar (el servidor filtra). En tiempo real: cuando llega
// uno nuevo, el contador sube y la campana se mueve, sin refrescar la página.
(function () {
  const ICONOS = { inscripcion: 'fa-user-plus', renovacion: 'fa-sync-alt', pedido: 'fa-shopping-bag', stock: 'fa-box-open', vencimiento: 'fa-calendar-times', reclamo: 'fa-book', permanencia: 'fa-hourglass-half' };
  const esc = (t) => String(t === undefined || t === null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hace = (f) => {
    const s = Math.max(0, (Date.now() - new Date(f).getTime()) / 1000);
    if (s < 60) return 'ahora';
    if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
    if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
    const d = Math.floor(s / 86400);
    return d === 1 ? 'ayer' : `hace ${d} días`;
  };

  function montar() {
    const usuario = document.querySelector('.gf-usuario');
    if (!usuario || document.querySelector('.gf-notif')) return;
    usuario.insertAdjacentHTML('beforebegin', `
      <div class="gf-notif">
        <button type="button" class="gf-notif-btn" aria-label="Notificaciones" aria-haspopup="true" aria-expanded="false" title="Notificaciones">
          <i class="fas fa-bell"></i><span class="gf-notif-cuenta" hidden>0</span>
        </button>
        <div class="gf-notif-panel" hidden>
          <div class="gf-notif-cabecera"><strong>Notificaciones</strong><button type="button" class="gf-notif-todas">Marcar todas como leídas</button></div>
          <div class="gf-notif-lista"><p class="gf-notif-vacio">Cargando…</p></div>
        </div>
      </div>`);
    const caja = document.querySelector('.gf-notif');
    const boton = caja.querySelector('.gf-notif-btn');
    const panel = caja.querySelector('.gf-notif-panel');
    const cuenta = caja.querySelector('.gf-notif-cuenta');
    const lista = caja.querySelector('.gf-notif-lista');
    let ultimas = null;

    function pintar(d) {
      const n = d.no_leidas;
      cuenta.hidden = !n;
      cuenta.textContent = n > 9 ? '9+' : String(n);
      boton.setAttribute('aria-label', n ? `Notificaciones: ${n} sin leer` : 'Notificaciones');
      if (ultimas !== null && n > ultimas) { // llegó una nueva: la campana se mueve
        boton.classList.remove('sonando'); void boton.offsetWidth; boton.classList.add('sonando');
      }
      ultimas = n;
      caja.querySelector('.gf-notif-todas').hidden = !n;
      lista.innerHTML = d.notificaciones.length ? d.notificaciones.map(x => `
        <a class="gf-notif-item${x.leida ? '' : ' nueva'}" href="${esc(x.enlace || '#')}" data-notif="${x.id}">
          <span class="gf-notif-icono tipo-${esc(x.tipo)}"><i class="fas ${ICONOS[x.tipo] || 'fa-bell'}"></i></span>
          <span class="gf-notif-texto"><strong>${esc(x.titulo)}</strong>${x.detalle ? `<small>${esc(x.detalle)}</small>` : ''}<em>${hace(x.creado_en)}</em></span>
        </a>`).join('') : '<p class="gf-notif-vacio"><i class="far fa-bell-slash"></i> No tienes notificaciones</p>';
    }
    async function cargar() {
      try {
        const r = await fetch('/api/notificaciones');
        if (r.ok) pintar(await r.json());
      } catch (e) { /* sin conexión: se reintenta con el siguiente aviso */ }
    }
    async function enviar(url) {
      const r = await fetch(url, { method: 'POST' });
      if (r.ok) pintar(await r.json());
    }
    const abrir = (si) => {
      panel.hidden = !si;
      boton.setAttribute('aria-expanded', String(si));
      caja.classList.toggle('abierto', si);
    };
    boton.addEventListener('click', () => abrir(panel.hidden));
    document.addEventListener('click', (e) => { if (!panel.hidden && !caja.contains(e.target)) abrir(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) { abrir(false); boton.focus(); } });
    caja.querySelector('.gf-notif-todas').addEventListener('click', () => enviar('/api/notificaciones/leidas'));
    // Clic en un aviso: queda leído y lleva a su pantalla
    lista.addEventListener('click', async (e) => {
      const a = e.target.closest('[data-notif]');
      if (!a) return;
      e.preventDefault();
      e.stopPropagation(); // no lo atiende la navegación general de los enlaces
      const destino = a.dataset.ir || a.getAttribute('href');
      try { await fetch(`/api/notificaciones/${a.dataset.notif}/leida`, { method: 'POST' }); } catch (err) { /* igual navega */ }
      if (destino && destino !== '#') window.location.href = destino;
      else cargar();
    });

    // Tiempo real
    const conectar = () => window.io('/web', { transports: ['websocket', 'polling'] }).on('actualizado', (d) => {
      if (d && d.areas && d.areas.includes('notificaciones')) cargar();
    });
    if (window.io) conectar();
    else {
      const s = document.createElement('script');
      s.src = '/socket.io/socket.io.js';
      s.onload = () => window.io && conectar();
      document.head.appendChild(s);
    }
    cargar();
    setInterval(() => { if (panel.hidden) cargar(); }, 5 * 60 * 1000); // refresca los "hace X min"
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(montar, 0));
  else montar();
})();
