// =============================================
// GIRL FIT - Equipos autorizados para el panel (Configuración)
// =============================================
// Autorizar: se genera un código de un solo uso (15 min) que se escribe en el equipo nuevo, en /equipo.
(function () {
  const tabla = document.getElementById('eq-tabla');
  if (!tabla) return;
  const ESTADOS = { Activo: 'text-bg-success', Pendiente: 'text-bg-warning', Revocado: 'text-bg-secondary' };
  const navegador = (ua) => {
    const t = String(ua || '');
    const sistema = /Android/i.test(t) ? 'Android' : /iPhone|iPad/i.test(t) ? 'iPhone' : /Windows/i.test(t) ? 'Windows' : /Mac/i.test(t) ? 'Mac' : '';
    const nav = /Edg\//.test(t) ? 'Edge' : /SamsungBrowser/.test(t) ? 'Samsung Internet' : /Chrome\//.test(t) ? 'Chrome' : /Firefox\//.test(t) ? 'Firefox' : /Safari\//.test(t) ? 'Safari' : '';
    return [nav, sistema].filter(Boolean).join(' · ');
  };

  async function cargar() {
    try {
      const r = await fetch('/api/equipos');
      if (r.status === 403) { tabla.closest('.col-12').remove(); return; } // solo el Administrador ve esta tarjeta
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'No se pudo cargar');
      document.getElementById('eq-este').innerHTML = d.este && d.este.local
        ? '<i class="fas fa-check-circle text-success me-1"></i>Estás en <b>la laptop del gimnasio</b> (siempre tiene acceso).'
        : d.este ? `<i class="fas fa-check-circle text-success me-1"></i>Estás en el equipo autorizado <b>${escaparHTML(d.este.nombre)}</b>.` : '';
      tabla.innerHTML = d.equipos.length ? d.equipos.map(e => `
        <tr>
          <td><b>${escaparHTML(e.nombre)}</b>${e.agente ? `<div class="text-muted">${escaparHTML(navegador(e.agente))}</div>` : ''}</td>
          <td><span class="badge ${ESTADOS[e.estado] || 'text-bg-light'}">${e.estado === 'Pendiente' ? (e.codigo_vencido ? 'Código vencido' : 'Esperando código') : escaparHTML(e.estado)}</span></td>
          <td>${escaparHTML(e.activado || '—')}</td>
          <td>${escaparHTML(e.usado || '—')}</td>
          <td>${escaparHTML(e.creado_por || '—')}</td>
          <td class="text-end text-nowrap">${e.estado !== 'Revocado' ? `<button class="btn btn-sm btn-outline-warning" data-eq-revocar="${e.id}" data-eq-nombre="${escaparHTML(e.nombre)}" title="Quitar el acceso (queda en la lista)"><i class="fas fa-ban me-1"></i>${e.estado === 'Activo' ? 'Revocar' : 'Anular'}</button>` : ''}
            <button class="btn btn-sm btn-outline-danger" data-eq-eliminar="${e.id}" data-eq-nombre="${escaparHTML(e.nombre)}" title="Eliminar de la lista"><i class="fas fa-trash"></i></button></td>
        </tr>`).join('') : '<tr><td colspan="6" class="text-muted text-center">Aún no hay equipos autorizados. Esta laptop siempre tiene acceso.</td></tr>';
    } catch (e) {
      tabla.innerHTML = `<tr><td colspan="6" class="text-danger text-center">${escaparHTML(e.message)}</td></tr>`;
    }
  }

  document.getElementById('eq-autorizar').addEventListener('click', async () => {
    const r = await Swal.fire({
      title: 'Autorizar un equipo', input: 'text', inputLabel: 'Nombre del equipo', inputPlaceholder: 'Ej.: Tablet recepción, Celular de Ana',
      inputAttributes: { maxlength: 80 }, showCancelButton: true, confirmButtonText: 'Generar código', cancelButtonText: 'Cancelar',
      preConfirm: async (nombre) => {
        const res = await fetch('/api/equipos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nombre }) });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) { Swal.showValidationMessage(d.error || 'No se pudo generar'); return false; }
        return d;
      }
    });
    if (!r.isConfirmed) return;
    const c = r.value;
    cargar();
    Swal.fire({
      title: 'Código de autorización',
      html: `<div style="font-size:2.2rem;font-weight:800;letter-spacing:.15em;color:#8A2F57;margin:.5rem 0">${escaparHTML(c.codigo)}</div>
        <p class="mb-1">Para <b>${escaparHTML(c.nombre)}</b>. Sirve <b>una sola vez</b> y vence en ${c.vence_minutos} minutos.</p>
        <p class="small text-muted mb-0"><b>Escríbelo en ese equipo</b> (no en esta laptop): abre allí la dirección del sistema y, cuando diga "Este equipo no está autorizado", escribe el código. Queda autorizado el equipo donde se escribe.</p>`,
      confirmButtonText: 'Listo'
    });
  });

  tabla.addEventListener('click', async (e) => {
    const borrar = e.target.closest('[data-eq-eliminar]');
    if (borrar) {
      const ok = await Swal.fire({ title: '¿Eliminar este equipo?', html: `<b>${escaparHTML(borrar.dataset.eqNombre)}</b> se quita de la lista y, si estaba autorizado, ya no podrá abrir el panel.`, icon: 'warning',
        showCancelButton: true, confirmButtonText: 'Sí, eliminar', cancelButtonText: 'Cancelar', confirmButtonColor: '#dc3545' });
      if (!ok.isConfirmed) return;
      const res = await fetch(`/api/equipos/${borrar.dataset.eqEliminar}/eliminar`, { method: 'DELETE' });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return Swal.fire('No se pudo', d.error || 'Intenta de nuevo', 'error');
      showToast('Equipo eliminado', 'success');
      return cargar();
    }
    const b = e.target.closest('[data-eq-revocar]');
    if (!b) return;
    const ok = await Swal.fire({ title: '¿Quitar la autorización?', html: `<b>${escaparHTML(b.dataset.eqNombre)}</b> ya no podrá abrir el panel.`, icon: 'warning',
      showCancelButton: true, confirmButtonText: 'Sí, quitar', cancelButtonText: 'Cancelar', confirmButtonColor: '#dc3545' });
    if (!ok.isConfirmed) return;
    const res = await fetch(`/api/equipos/${b.dataset.eqRevocar}`, { method: 'DELETE' });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return Swal.fire('No se pudo', d.error || 'Intenta de nuevo', 'error');
    showToast('Autorización quitada', 'success');
    cargar();
  });

  // Tiempo real: se vuelve a cargar cuando el servidor avisa que cambió (sin refrescar la página)
  const sc = document.createElement('script');
  sc.src = '/socket.io/socket.io.js';
  sc.onload = () => {
    if (!window.io) return;
    window.io('/web', { transports: ['websocket', 'polling'] }).on('actualizado', (d) => { if (d && d.areas && d.areas.includes('equipos')) cargar(); });
  };
  document.head.appendChild(sc);

  cargar();
})();
