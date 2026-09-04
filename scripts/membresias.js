// =============================================
// GIRL FIT - Módulo de Membresías
// =============================================

document.addEventListener('DOMContentLoaded', () => {
  cargarMembresias();
  cargarUsuariosSelect('membresia_usuario');
  const form = document.getElementById('formMembresia');
  if (form) form.addEventListener('submit', guardarMembresia);
  
  // Fecha de inicio por defecto: hoy
  const hoy = new Date().toISOString().split('T')[0];
  const inicioInput = document.getElementById('membresia_inicio');
  if (inicioInput) {
    inicioInput.value = hoy;
    calcularVencimiento();
  }
});

async function cargarUsuariosSelect(selectId) {
  try {
    const res = await fetch('/api/usuarios');
    const data = await res.json();
    const select = document.getElementById(selectId);
    if (!select) return;
    const opts = data.filter(u => u.estado === 'Activo').map(u =>
      `<option value="${u.id}">${u.nombre} (${u.correo})</option>`
    ).join('');
    select.innerHTML = '<option value="">Selecciona un usuario...</option>' + opts;
  } catch (e) { console.error(e); }
}

async function cargarMembresias() {
  try {
    const res = await fetch('/api/membresias');
    const data = await res.json();
    const tbody = document.getElementById('tabla-membresias');
    if (!tbody) return;

    if (data.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" class="text-center">No hay membresías registradas</td></tr>';
      return;
    }

    window._membresiasData = data;
    tbody.innerHTML = data.map(m => {
      const inicio = m.fecha_inicio ? new Date(m.fecha_inicio).toLocaleDateString('es-PE') : '-';
      const vence = m.fecha_vencimiento ? new Date(m.fecha_vencimiento).toLocaleDateString('es-PE') : '-';
      const hoy = new Date();
      const vencDate = new Date(m.fecha_vencimiento);
      const diasRestantes = Math.ceil((vencDate - hoy) / (1000 * 60 * 60 * 24));
      
      let badgeClass = 'bg-success';
      let estadoLabel = m.estado;
      if (m.estado === 'Vencida' || diasRestantes < 0) badgeClass = 'bg-danger';
      else if (m.estado === 'Cancelada') badgeClass = 'bg-secondary';
      else if (diasRestantes <= 7) badgeClass = 'bg-warning text-dark';

      return `<tr>
        <td>${m.id}</td>
        <td><strong>${m.usuario_nombre}</strong><br><small class="text-muted">${m.usuario_correo || ''}</small></td>
        <td><span class="badge" style="background-color: var(--gf-pink); color: #333;">${m.tipo}</span></td>
        <td>S/. ${Number(m.precio).toFixed(2)}</td>
        <td>${inicio}</td>
        <td>${vence}${diasRestantes > 0 && m.estado === 'Activa' ? '<br><small class="text-muted">' + diasRestantes + ' días restantes</small>' : ''}</td>
        <td><span class="badge ${badgeClass}">${estadoLabel}</span></td>
        <td>
          <button class="btn btn-sm btn-outline-primary" onclick="editarMembresia(${m.id})"><i class="fas fa-edit"></i></button>
          <button class="btn btn-sm btn-outline-danger" onclick="eliminarMembresia(${m.id})"><i class="fas fa-trash"></i></button>
        </td>
      </tr>`;
    }).join('');
  } catch (err) { console.error(err); }
}

window.calcularVencimiento = function() {
  const tipo = document.getElementById('membresia_tipo')?.value;
  const inicio = document.getElementById('membresia_inicio')?.value;
  const vencInput = document.getElementById('membresia_vencimiento');
  if (!tipo || !inicio || !vencInput) return;

  const meses = { 'Mensual': 1, 'Trimestral': 3, 'Semestral': 6, 'Anual': 12 };
  const m = meses[tipo] || 1;
  const fechaInicio = new Date(inicio);
  fechaInicio.setMonth(fechaInicio.getMonth() + m);
  vencInput.value = fechaInicio.toISOString().split('T')[0];
};

async function guardarMembresia(e) {
  e.preventDefault();
  const id = document.getElementById('membresia_id').value;
  const data = {
    usuario_id: document.getElementById('membresia_usuario').value,
    tipo: document.getElementById('membresia_tipo').value,
    precio: document.getElementById('membresia_precio').value,
    fecha_inicio: document.getElementById('membresia_inicio').value,
    fecha_vencimiento: document.getElementById('membresia_vencimiento').value,
    estado: document.getElementById('membresia_estado').value,
    observaciones: document.getElementById('membresia_obs').value
  };

  try {
    const res = await fetch(id ? `/api/membresias/${id}` : '/api/membresias', {
      method: id ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (res.ok) {
      bootstrap.Modal.getInstance(document.getElementById('modalMembresia')).hide();
      cargarMembresias();
      if(typeof showToast === 'function') {
        showToast(id ? 'Membresía actualizada correctamente' : 'Membresía creada correctamente', 'success');
      } else {
        alert('Membresía guardada correctamente');
      }
    } else {
      const err = await res.json();
      if(typeof showToast === 'function') { showToast(err.error || 'Error al guardar', 'error'); }
      else { alert(err.error || 'Error al guardar'); }
    }
  } catch (err) { 
    if(typeof showToast === 'function') { showToast('Error de conexión', 'error'); }
  }
}

async function eliminarMembresia(id) {
  if (!confirm('¿Eliminar esta membresía?')) return;
  try {
    const res = await fetch(`/api/membresias/${id}`, { method: 'DELETE' });
    if (res.ok) {
      cargarMembresias();
      if(typeof showToast === 'function') { showToast('Membresía eliminada', 'success'); }
    }
  } catch (err) { 
    if(typeof showToast === 'function') { showToast('Error al eliminar', 'error'); } 
  }
}

window.abrirModalCrearMembresia = function() {
  document.getElementById('formMembresia').reset();
  document.getElementById('membresia_id').value = '';
  document.getElementById('modalMembresiaLabel').textContent = 'Nueva Membresía';
  const hoy = new Date().toISOString().split('T')[0];
  document.getElementById('membresia_inicio').value = hoy;
  calcularVencimiento();
  new bootstrap.Modal(document.getElementById('modalMembresia')).show();
};

window.editarMembresia = function(id) {
  const m = (window._membresiasData || []).find(x => x.id === id);
  if (!m) return;
  document.getElementById('membresia_id').value = m.id;
  document.getElementById('membresia_usuario').value = m.usuario_id;
  document.getElementById('membresia_tipo').value = m.tipo;
  document.getElementById('membresia_precio').value = m.precio;
  document.getElementById('membresia_inicio').value = m.fecha_inicio?.split('T')[0] || '';
  document.getElementById('membresia_vencimiento').value = m.fecha_vencimiento?.split('T')[0] || '';
  document.getElementById('membresia_estado').value = m.estado;
  document.getElementById('membresia_obs').value = m.observaciones || '';
  document.getElementById('modalMembresiaLabel').textContent = 'Editar Membresía';
  new bootstrap.Modal(document.getElementById('modalMembresia')).show();
};
