// =============================================
// GIRL FIT - Módulo de Pagos
// =============================================

document.addEventListener('DOMContentLoaded', () => {
  cargarPagos();
  cargarUsuariosSelectPago();
  const form = document.getElementById('formPago');
  if (form) form.addEventListener('submit', guardarPago);
});

async function cargarUsuariosSelectPago() {
  try {
    const res = await fetch('/api/usuarios');
    const data = await res.json();
    const select = document.getElementById('pago_usuario');
    if (!select) return;
    const opts = data.filter(u => u.estado === 'Activo').map(u =>
      `<option value="${u.id}">${u.nombre}</option>`
    ).join('');
    select.innerHTML = '<option value="">Selecciona un usuario...</option>' + opts;
  } catch (e) { console.error(e); }
}

async function cargarPagos() {
  try {
    const res = await fetch('/api/pagos');
    const data = await res.json();
    const tbody = document.getElementById('tabla-pagos');
    if (!tbody) return;

    if (data.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" class="text-center">No hay pagos registrados</td></tr>';
      return;
    }

    window._pagosData = data;
    tbody.innerHTML = data.map(p => {
      const fecha = p.fecha_pago ? new Date(p.fecha_pago).toLocaleDateString('es-PE') : '-';
      let estadoBadge = 'bg-success';
      if (p.estado === 'Pendiente') estadoBadge = 'bg-warning text-dark';
      if (p.estado === 'Cancelado') estadoBadge = 'bg-secondary';

      let metodoBadge = '';
      const metodoColors = { 'Yape': '#6f42c1', 'Plin': '#198754', 'Efectivo': '#0dcaf0', 'Transferencia': '#0d6efd', 'Tarjeta': '#fd7e14' };
      const mc = metodoColors[p.metodo_pago] || '#6c757d';

      return `<tr>
        <td>${p.id}</td>
        <td><strong>${p.usuario_nombre}</strong></td>
        <td>${p.concepto}</td>
        <td class="fw-bold" style="color: var(--gf-pink);">S/. ${Number(p.monto).toFixed(2)}</td>
        <td><span class="badge" style="background-color: ${mc};">${p.metodo_pago}</span></td>
        <td><span class="badge ${estadoBadge}">${p.estado}</span></td>
        <td>${fecha}</td>
        <td>
          <button class="btn btn-sm btn-outline-primary" onclick="editarPago(${p.id})"><i class="fas fa-edit"></i></button>
          <button class="btn btn-sm btn-outline-danger" onclick="eliminarPago(${p.id})"><i class="fas fa-trash"></i></button>
        </td>
      </tr>`;
    }).join('');
  } catch (err) { console.error(err); }
}

async function guardarPago(e) {
  e.preventDefault();
  const id = document.getElementById('pago_id').value;
  const data = {
    usuario_id: document.getElementById('pago_usuario').value,
    concepto: document.getElementById('pago_concepto').value,
    monto: document.getElementById('pago_monto').value,
    metodo_pago: document.getElementById('pago_metodo').value,
    estado: document.getElementById('pago_estado').value,
    comprobante: document.getElementById('pago_comprobante').value
  };

  try {
    const res = await fetch(id ? `/api/pagos/${id}` : '/api/pagos', {
      method: id ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (res.ok) {
      bootstrap.Modal.getInstance(document.getElementById('modalPago')).hide();
      cargarPagos();
      if (typeof showToast === 'function') {
        showToast(id ? 'Pago actualizado correctamente' : 'Pago registrado correctamente', 'success');
      } else {
         alert('Pago guardado correctamente');
      }
    } else {
      const err = await res.json();
      if (typeof showToast === 'function') { showToast(err.error || 'Error al guardar', 'error'); }
      else { alert(err.error || 'Error al guardar'); }
    }
  } catch (err) { 
     if(typeof showToast === 'function') { showToast('Error de conexión', 'error'); } 
  }
}

async function eliminarPago(id) {
  if (!confirm('¿Eliminar este pago?')) return;
  try {
    const res = await fetch(`/api/pagos/${id}`, { method: 'DELETE' });
    if (res.ok) {
      cargarPagos();
      if (typeof showToast === 'function') { showToast('Pago eliminado', 'success'); }
    }
  } catch (err) { 
    if (typeof showToast === 'function') { showToast('Error al eliminar', 'error'); } 
  }
}

window.abrirModalCrearPago = function() {
  document.getElementById('formPago').reset();
  document.getElementById('pago_id').value = '';
  document.getElementById('modalPagoLabel').textContent = 'Registrar Pago';
  new bootstrap.Modal(document.getElementById('modalPago')).show();
};

window.editarPago = function(id) {
  const p = (window._pagosData || []).find(x => x.id === id);
  if (!p) return;
  document.getElementById('pago_id').value = p.id;
  document.getElementById('pago_usuario').value = p.usuario_id;
  document.getElementById('pago_concepto').value = p.concepto;
  document.getElementById('pago_monto').value = p.monto;
  document.getElementById('pago_metodo').value = p.metodo_pago;
  document.getElementById('pago_estado').value = p.estado;
  document.getElementById('pago_comprobante').value = p.comprobante || '';
  document.getElementById('modalPagoLabel').textContent = 'Editar Pago';
  new bootstrap.Modal(document.getElementById('modalPago')).show();
};
