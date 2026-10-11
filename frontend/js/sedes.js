// =============================================
// GIRL FIT - Módulo Sedes (se publican en la página web)
// =============================================
let sedesData = [];
const $id = (id) => document.getElementById(id);

async function cargarSedes() {
  const tbody = $id('tabla-sedes');
  try {
    const res = await fetch('/api/sedes');
    sedesData = await res.json();
    if (!res.ok) throw new Error(sedesData.error || 'No se pudieron cargar las sedes');
    tbody.innerHTML = !sedesData.length
      ? '<tr><td colspan="8" class="text-center text-muted py-4">Aún no hay sedes registradas</td></tr>'
      : sedesData.map(s => `
        <tr>
          <td>${s.orden}</td>
          <td><strong>${escaparHTML(s.nombre)}</strong>${s.latitud !== null ? `<div><a class="small" target="_blank" rel="noopener" href="https://www.google.com/maps?q=${s.latitud},${s.longitud}"><i class="fas fa-map-marker-alt"></i> Ver mapa</a></div>` : ''}</td>
          <td>${escaparHTML(s.direccion)}</td>
          <td class="small">${escaparHTML(s.horario || '-')}</td>
          <td>${escaparHTML(s.telefono || '-')}</td>
          <td>${s.entrenadoras}</td>
          <td><span class="badge ${s.estado === 'Activo' ? 'bg-success' : 'bg-secondary'}">${escaparHTML(s.estado)}</span></td>
          <td class="text-nowrap">
            <button class="btn btn-sm btn-outline-primary" data-on-click="abrirSede" data-args="${accionArgs(s.id)}" title="Editar"><i class="fas fa-edit"></i></button>
            <button class="btn btn-sm btn-outline-danger" data-on-click="eliminarSede" data-args="${accionArgs(s.id)}" title="Eliminar"><i class="fas fa-trash"></i></button>
          </td>
        </tr>`).join('');
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="8" class="text-center text-danger py-4">${escaparHTML(e.message)}</td></tr>`;
  }
}

window.abrirSede = function (id) {
  const s = sedesData.find(x => x.id === id) || {};
  $id('formSede').reset();
  $id('tituloSede').textContent = s.id ? 'Editar sede' : 'Nueva sede';
  $id('sede_id').value = s.id || '';
  $id('sede_nombre').value = s.nombre || '';
  $id('sede_direccion').value = s.direccion || '';
  $id('sede_horario').value = s.horario || '';
  $id('sede_telefono').value = s.telefono || '';
  $id('sede_latitud').value = s.latitud ?? '';
  $id('sede_longitud').value = s.longitud ?? '';
  $id('sede_orden').value = s.orden ?? (sedesData.length + 1);
  $id('sede_estado').value = s.estado || 'Activo';
  bootstrap.Modal.getOrCreateInstance($id('modalSede')).show();
};

window.eliminarSede = async function (id) {
  const s = sedesData.find(x => x.id === id);
  const r = await Swal.fire({ icon: 'warning', title: 'Eliminar sede', html: `¿Eliminar <b>${escaparHTML(s.nombre)}</b>? Dejará de verse en la web y sus entrenadoras quedarán sin sede.`, showCancelButton: true, confirmButtonColor: '#d33', confirmButtonText: 'Eliminar', cancelButtonText: 'Cancelar' });
  if (!r.isConfirmed) return;
  const res = await fetch(`/api/sedes/${id}`, { method: 'DELETE' });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) return Swal.fire('Error', d.error || 'No se pudo eliminar', 'error');
  showToast('Sede eliminada', 'success');
  cargarSedes();
};

document.addEventListener('DOMContentLoaded', () => {
  cargarSedes();
  $id('formSede').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = $id('sede_id').value;
    const datos = {
      nombre: $id('sede_nombre').value, direccion: $id('sede_direccion').value, horario: $id('sede_horario').value,
      telefono: $id('sede_telefono').value, latitud: $id('sede_latitud').value, longitud: $id('sede_longitud').value,
      orden: $id('sede_orden').value, estado: $id('sede_estado').value
    };
    const res = await fetch(id ? `/api/sedes/${id}` : '/api/sedes', { method: id ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return Swal.fire('Revisa los datos', d.error || 'No se pudo guardar', 'warning');
    bootstrap.Modal.getInstance($id('modalSede')).hide();
    showToast('Sede guardada', 'success');
    cargarSedes();
  });
});
