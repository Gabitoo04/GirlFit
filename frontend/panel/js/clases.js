// =============================================
// GIRL FIT - Módulo Clases: horario semanal y reservas de los próximos 7 días
// =============================================
let clasesData = [];
const $id = (id) => document.getElementById(id);
const fechaCorta = (f) => { const [a, m, d] = f.split('-').map(Number); const t = new Date(a, m - 1, d).toLocaleDateString('es-PE', { weekday: 'short', day: 'numeric', month: 'short' }); return t.charAt(0).toUpperCase() + t.slice(1); };

async function cargarSesiones() {
  const caja = $id('sesiones-clases');
  try {
    const res = await fetch('/api/clases/sesiones');
    const lista = await res.json();
    if (!res.ok) throw new Error(lista.error);
    caja.innerHTML = !lista.length
      ? '<div class="col-12 text-muted">No hay clases en los próximos 7 días. Crea el horario con "Nueva clase".</div>'
      : lista.map(s => {
        const pct = Math.min(100, Math.round((s.reservadas / s.cupos) * 100));
        const color = pct >= 100 ? 'bg-danger' : pct >= 75 ? 'bg-warning' : 'bg-success';
        return `<div class="col-md-6 col-xl-4"><div class="table-container h-100 p-3">
          <div class="d-flex justify-content-between align-items-start gap-2">
            <div><div class="fw-bold">${escaparHTML(s.nombre)}</div><div class="small text-muted">${fechaCorta(s.fecha)} · ${s.hora} · ${s.duracion_min} min</div>
            <div class="small text-muted">${escaparHTML([s.entrenadora, s.sede].filter(Boolean).join(' · '))}</div></div>
            <button class="btn btn-sm btn-outline-secondary text-nowrap" data-on-click="verReservas" data-args="${accionArgs(s.clase_id, s.fecha, s.nombre)}"><i class="fas fa-list me-1"></i>Lista</button>
          </div>
          <div class="progress mt-2" style="height: 8px;"><div class="progress-bar ${color}" style="width: ${pct}%"></div></div>
          <div class="small mt-1">${s.reservadas}/${s.cupos} reservadas${s.en_espera ? ` · <b>${s.en_espera} en espera</b>` : ''}</div>
        </div></div>`;
      }).join('');
  } catch (e) { caja.innerHTML = `<div class="col-12 text-danger">${escaparHTML(e.message || 'No se pudo cargar')}</div>`; }
}

async function cargarClases() {
  const tbody = $id('tabla-clases');
  try {
    const res = await fetch('/api/clases');
    clasesData = await res.json();
    if (!res.ok) throw new Error(clasesData.error);
    tbody.innerHTML = !clasesData.length
      ? '<tr><td colspan="9" class="text-center text-muted py-4">Aún no hay clases en el horario</td></tr>'
      : clasesData.map(c => `<tr>
          <td>${escaparHTML(c.dia)}</td><td>${c.hora}</td>
          <td><strong>${escaparHTML(c.nombre)}</strong>${c.descripcion ? `<div class="small text-muted">${escaparHTML(c.descripcion)}</div>` : ''}</td>
          <td>${escaparHTML(c.entrenadora || '-')}</td><td>${escaparHTML(c.sede || '-')}</td>
          <td>${c.duracion_min} min</td><td>${c.cupos}</td>
          <td><span class="badge ${c.estado === 'Activa' ? 'bg-success' : 'bg-secondary'}">${escaparHTML(c.estado)}</span></td>
          <td class="text-nowrap">
            <button class="btn btn-sm btn-outline-primary" data-on-click="abrirClase" data-args="${accionArgs(c.id)}" title="Editar"><i class="fas fa-edit"></i></button>
            <button class="btn btn-sm btn-outline-danger" data-on-click="eliminarClase" data-args="${accionArgs(c.id)}" title="Eliminar"><i class="fas fa-trash"></i></button>
          </td></tr>`).join('');
  } catch (e) { tbody.innerHTML = `<tr><td colspan="9" class="text-center text-danger py-4">${escaparHTML(e.message || 'No se pudo cargar')}</td></tr>`; }
}

// Entrenadoras y sedes (listas públicas: no exigen el permiso de esos módulos)
async function cargarOpciones() {
  const llenar = async (url, id) => {
    try {
      const lista = await (await fetch(url)).json();
      $id(id).innerHTML = '<option value="">Sin asignar</option>' + lista.map(x => `<option value="${x.id}">${escaparHTML(x.nombre)}</option>`).join('');
    } catch (e) { /* queda "Sin asignar" */ }
  };
  await Promise.all([llenar('/api/publico/entrenadoras', 'clase_entrenadora'), llenar('/api/publico/sedes', 'clase_sede')]);
}

window.abrirClase = function (id) {
  const c = clasesData.find(x => x.id === id) || {};
  $id('formClase').reset();
  $id('tituloClase').textContent = c.id ? 'Editar clase' : 'Nueva clase';
  $id('clase_id').value = c.id || '';
  $id('clase_nombre').value = c.nombre || '';
  $id('clase_descripcion').value = c.descripcion || '';
  $id('clase_dia').value = c.dia_semana || 1;
  $id('clase_hora').value = c.hora || '19:00';
  $id('clase_duracion').value = c.duracion_min || 60;
  $id('clase_cupos').value = c.cupos || 20;
  $id('clase_entrenadora').value = c.entrenadora_id || '';
  $id('clase_sede').value = c.sede_id || '';
  $id('clase_estado').value = c.estado || 'Activa';
  bootstrap.Modal.getOrCreateInstance($id('modalClase')).show();
};

window.eliminarClase = async function (id) {
  const c = clasesData.find(x => x.id === id);
  const r = await Swal.fire({ icon: 'warning', title: `¿Eliminar ${escaparHTML(c ? c.nombre : 'la clase')}?`, text: 'Se cancelan sus reservas futuras y se avisa por correo a esas clientas.', showCancelButton: true, confirmButtonText: 'Eliminar', cancelButtonText: 'Cancelar', confirmButtonColor: '#d33' });
  if (!r.isConfirmed) return;
  const res = await fetch(`/api/clases/${id}`, { method: 'DELETE' });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) return Swal.fire('No se pudo eliminar', d.error || '', 'error');
  showToast(d.reservas_canceladas ? `Clase eliminada; ${d.reservas_canceladas} reserva(s) canceladas` : 'Clase eliminada', 'success');
  recargar();
};

window.verReservas = async function (claseId, fecha, nombre) {
  const res = await fetch(`/api/clases/${claseId}/reservas?fecha=${fecha}`);
  const lista = await res.json().catch(() => []);
  Swal.fire({
    title: `${escaparHTML(nombre)} · ${fechaCorta(fecha)}`, width: 640, confirmButtonText: 'Cerrar',
    html: !lista.length ? '<p class="text-muted">Aún no hay reservas.</p>'
      : `<table class="table table-sm text-start small"><thead><tr><th>#</th><th>Clienta</th><th>DNI</th><th>Celular</th><th>Estado</th></tr></thead><tbody>${lista.map((r, i) => `<tr><td>${i + 1}</td><td>${escaparHTML(r.nombre)}</td><td>${escaparHTML(r.documento || '-')}</td><td>${escaparHTML(r.telefono || '-')}</td><td><span class="badge ${r.estado === 'Reservada' ? 'bg-success' : 'bg-warning text-dark'}">${escaparHTML(r.estado)}</span></td></tr>`).join('')}</tbody></table>`
  });
};

function recargar() { cargarSesiones(); cargarClases(); }

document.addEventListener('DOMContentLoaded', () => {
  cargarOpciones();
  recargar();
  $id('formClase').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = $id('clase_id').value;
    const cuerpo = {
      nombre: $id('clase_nombre').value, descripcion: $id('clase_descripcion').value, dia_semana: $id('clase_dia').value,
      hora_inicio: $id('clase_hora').value, duracion_min: $id('clase_duracion').value, cupos: $id('clase_cupos').value,
      entrenadora_id: $id('clase_entrenadora').value || null, sede_id: $id('clase_sede').value || null, estado: $id('clase_estado').value
    };
    const res = await fetch(id ? `/api/clases/${id}` : '/api/clases', { method: id ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return Swal.fire('Revisa los datos', d.error || 'No se pudo guardar', 'warning');
    bootstrap.Modal.getInstance($id('modalClase')).hide();
    showToast('Clase guardada', 'success');
    recargar();
  });
  // Tiempo real: una reserva o cancelación desde la web actualiza los cupos sin recargar
  const s = document.createElement('script');
  s.src = '/socket.io/socket.io.js';
  s.onload = () => {
    if (!window.io) return;
    window.io('/web', { transports: ['websocket', 'polling'] }).on('actualizado', (d) => { if (d && d.areas && d.areas.includes('clases')) cargarSesiones(); });
  };
  document.head.appendChild(s);
});
