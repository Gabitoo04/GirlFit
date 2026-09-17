document.addEventListener('DOMContentLoaded', () => {
  cargarRutinas();
  const form = document.getElementById('formRutina');
  if (form) form.addEventListener('submit', guardarRutina);
});

async function cargarRutinas() {
  try {
    const res = await fetch('/api/rutinas');
    const data = await res.json();
    const tbody = document.getElementById('tabla-rutinas');
    if (!tbody) return;
    
    if (data.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="text-center">No hay rutinas</td></tr>';
      return;
    }
    
    tbody.innerHTML = data.map(item => `
      <tr>
        <td>${item.id}</td>
        <td><strong>${item.nombre}</strong></td>
        <td>${item.dias_semana || '-'}</td>
        <td>${item.grupos_musculares || '-'}</td>
        <td><span class="badge bg-${item.estado === 'Activa' ? 'success' : 'secondary'}">${item.estado}</span></td>
        <td class="admin-action-col">
          <button class="btn btn-sm btn-outline-primary" onclick="editarRutina(${item.id})"><i class="fas fa-edit"></i></button>
          <button class="btn btn-sm btn-outline-danger" onclick="eliminarRutina(${item.id})"><i class="fas fa-trash"></i></button>
        </td>
      </tr>
    `).join('');
    
    // Guardar datos para editar
    window._rutinasData = data;
  } catch (err) { console.error(err); }
}

// Leer checkboxes seleccionados y devolver como string separado por comas
function getCheckedValues(name) {
  const checks = document.querySelectorAll(`input[name="${name}"]:checked`);
  return Array.from(checks).map(c => c.value).join(', ');
}

// Marcar checkboxes desde un string separado por comas
function setCheckedValues(name, valuesStr) {
  // Primero desmarcar todos
  document.querySelectorAll(`input[name="${name}"]`).forEach(c => c.checked = false);
  if (!valuesStr) return;
  const values = valuesStr.split(',').map(v => v.trim());
  values.forEach(val => {
    const checkbox = document.querySelector(`input[name="${name}"][value="${val}"]`);
    if (checkbox) checkbox.checked = true;
  });
}

async function guardarRutina(e) {
  e.preventDefault();
  const id = document.getElementById('rutina_id').value;
  const data = {
    nombre: document.getElementById('nombreRutina').value,
    dias_semana: getCheckedValues('diaRutina'),
    grupos_musculares: getCheckedValues('musculoRutina'),
    ejercicios: document.getElementById('ejerciciosRutina').value,
    estado: document.getElementById('estadoRutina').value
  };

  try {
    const res = await fetch(id ? `/api/rutinas/${id}` : '/api/rutinas', {
      method: id ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (res.ok) {
      bootstrap.Modal.getInstance(document.getElementById('modalRutina')).hide();
      cargarRutinas();
      showToast('Operación exitosa', 'success');
    } else {
      const err = await res.json();
      alert(err.error || 'Error al guardar');
    }
  } catch (err) { console.error(err); }
}

async function eliminarRutina(id) {
  if (!confirm('¿Seguro que deseas eliminar esta rutina?')) return;
  try {
    await fetch(`/api/rutinas/${id}`, { method: 'DELETE' });
    cargarRutinas();
  } catch (err) { console.error(err); }
}

window.abrirModalCrearRutina = function() {
  document.getElementById('formRutina').reset();
  document.getElementById('rutina_id').value = '';
  // Desmarcar todos los checkboxes
  document.querySelectorAll('input[name="diaRutina"], input[name="musculoRutina"]').forEach(c => c.checked = false);
  new bootstrap.Modal(document.getElementById('modalRutina')).show();
};

window.editarRutina = function(id) {
  const item = (window._rutinasData || []).find(r => r.id === id);
  if (!item) return;
  document.getElementById('rutina_id').value = item.id;
  document.getElementById('nombreRutina').value = item.nombre;
  setCheckedValues('diaRutina', item.dias_semana);
  setCheckedValues('musculoRutina', item.grupos_musculares);
  document.getElementById('ejerciciosRutina').value = item.ejercicios || '';
  document.getElementById('estadoRutina').value = item.estado;
  new bootstrap.Modal(document.getElementById('modalRutina')).show();
};
