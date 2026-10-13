// =============================================
// GIRL FIT - Libro de Reclamaciones (hojas que llegan desde la página web)
// =============================================
let reclamosData = [];
const $id = (id) => document.getElementById(id);
const fechaPe = (f) => (f ? String(f).slice(0, 10).split('-').reverse().join('/') : '-');

function plazo(r) {
  if (r.estado === 'Respondido') return `<span class="text-muted small">Respondido el ${new Date(r.respondido_en).toLocaleDateString('es-PE')}</span>`;
  return `<span class="badge ${r.vencida ? 'bg-danger' : 'bg-warning text-dark'}">${r.vencida ? 'Vencido: ' : ''}${fechaPe(r.fecha_limite)}</span>`;
}

async function cargarReclamos() {
  const tbody = $id('tabla-reclamos');
  try {
    const res = await fetch('/api/reclamaciones');
    reclamosData = await res.json();
    if (!res.ok) throw new Error(reclamosData.error || 'No se pudieron cargar las hojas');
    const pendientes = reclamosData.filter(r => r.estado === 'Pendiente');
    $id('resumen-reclamos').innerHTML =
      `<span class="badge bg-warning text-dark fs-6">${pendientes.length} pendiente(s)</span>` +
      (pendientes.some(r => r.vencida) ? `<span class="badge bg-danger fs-6">${pendientes.filter(r => r.vencida).length} fuera de plazo</span>` : '');
    tbody.innerHTML = !reclamosData.length
      ? '<tr><td colspan="8" class="text-center text-muted py-4">Aún no hay hojas de reclamación</td></tr>'
      : reclamosData.map(r => `
        <tr>
          <td><strong>${escaparHTML(r.codigo)}</strong></td>
          <td class="small">${new Date(r.creado_en).toLocaleDateString('es-PE')}</td>
          <td><span class="badge ${r.tipo === 'Reclamo' ? 'bg-primary' : 'bg-info text-dark'}">${escaparHTML(r.tipo)}</span></td>
          <td>${escaparHTML(r.nombre)}${r.cliente_id ? ' <span class="badge bg-success" title="Su DNI está registrado como socia">Socia</span>' : ''}<div class="small text-muted">${escaparHTML(r.correo)}</div></td>
          <td class="small" style="max-width: 280px;">${escaparHTML(r.detalle.length > 90 ? r.detalle.slice(0, 90) + '…' : r.detalle)}</td>
          <td>${plazo(r)}</td>
          <td><span class="badge ${r.estado === 'Respondido' ? 'bg-success' : 'bg-secondary'}">${escaparHTML(r.estado)}</span></td>
          <td><button class="btn btn-sm ${r.estado === 'Pendiente' ? 'btn-gym' : 'btn-outline-secondary'}" data-on-click="abrirReclamo" data-args="${accionArgs(r.id)}">${r.estado === 'Pendiente' ? 'Responder' : 'Ver'}</button></td>
        </tr>`).join('');
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="8" class="text-center text-danger py-4">${escaparHTML(e.message)}</td></tr>`;
  }
}

window.abrirReclamo = function (id) {
  const r = reclamosData.find(x => x.id === id);
  if (!r) return;
  const fila = (k, v) => (v === null || v === undefined || v === '' ? '' : `<tr><th class="text-muted fw-normal" style="width: 35%;">${k}</th><td>${escaparHTML(String(v))}</td></tr>`);
  $id('tituloReclamo').textContent = `${r.tipo} · Hoja ${r.codigo}`;
  $id('reclamo_id').value = r.id;
  $id('detalleReclamo').innerHTML = `<table class="table table-sm mb-0">
    ${fila('Fecha', new Date(r.creado_en).toLocaleString('es-PE'))}
    ${fila('Consumidora', r.nombre + (r.cliente_id ? ' (socia registrada)' : ''))}${fila('Documento', `${r.documento_tipo} ${r.documento}`)}
    ${fila('Domicilio', r.domicilio)}${fila('Celular', r.telefono)}${fila('Correo', r.correo)}
    ${r.menor ? fila('Padre/madre/tutor', r.apoderado) : ''}
    ${fila('Bien contratado', `${r.bien_tipo}: ${r.bien_descripcion}`)}
    ${fila('Monto reclamado', r.monto !== null ? `S/ ${Number(r.monto).toFixed(2)}` : '')}
    ${fila('Detalle', r.detalle)}${fila('Pedido', r.pedido)}
    ${fila('Responder hasta', fechaPe(r.fecha_limite))}
    ${r.estado === 'Respondido' ? fila('Respuesta', r.respuesta) + fila('Respondido por', r.respondido_por) : ''}
  </table>`;
  const pendiente = r.estado === 'Pendiente';
  $id('bloqueRespuesta').classList.toggle('d-none', !pendiente);
  $id('btnResponder').classList.toggle('d-none', !pendiente);
  $id('reclamo_respuesta').value = '';
  $id('reclamo_respuesta').required = pendiente;
  bootstrap.Modal.getOrCreateInstance($id('modalReclamo')).show();
};

document.addEventListener('DOMContentLoaded', () => {
  cargarReclamos();
  $id('formReclamo').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = $id('reclamo_id').value;
    const r = await Swal.fire({ icon: 'question', title: 'Enviar respuesta', text: 'Se enviará al correo de la consumidora y no se podrá modificar.', showCancelButton: true, confirmButtonText: 'Enviar', cancelButtonText: 'Cancelar' });
    if (!r.isConfirmed) return;
    const res = await fetch(`/api/reclamaciones/${id}/respuesta`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ respuesta: $id('reclamo_respuesta').value }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return Swal.fire('No se pudo enviar', d.error || 'Intenta de nuevo', 'warning');
    bootstrap.Modal.getInstance($id('modalReclamo')).hide();
    showToast('Respuesta enviada', 'success');
    cargarReclamos();
  });
});
