document.addEventListener('DOMContentLoaded', () => {
  cargarPerfiles();
  const form = document.getElementById('formPerfil');
  if (form) form.addEventListener('submit', guardarPerfil);
});

async function cargarPerfiles() {
  try {
    const res = await fetch('/api/perfiles');
    const data = await res.json();
    const tbody = document.getElementById('tabla-perfiles');
    if (!tbody) return;
    
    if (data.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="text-center">No hay perfiles</td></tr>';
      return;
    }
    
    tbody.innerHTML = data.map(item => `
      <tr>
        <td>${item.id}</td>
        <td>${item.nombre}</td>
        <td>${item.permisos || 'Todos'}</td>
        <td><span class="badge bg-${item.usuarios_asignados > 0 ? 'info' : 'secondary'}">${item.usuarios_asignados} Usuarios</span></td>
        <td>
          <button class="btn btn-sm btn-outline-primary" onclick="editarPerfil(${item.id}, '${item.nombre}', '${item.permisos || ''}', '${item.estado}')"><i class="fas fa-edit"></i></button>
          <button class="btn btn-sm btn-outline-danger" onclick="eliminarPerfil(${item.id})"><i class="fas fa-trash"></i></button>
        </td>
      </tr>
    `).join('');
  } catch (err) { console.error(err); }
}

async function guardarPerfil(e) {
  e.preventDefault();
  const id = document.getElementById('perfil_id').value;
  const data = {
    nombre: document.getElementById('nombrePerfil').value,
    permisos: document.getElementById('permisosPerfil').value,
    estado: document.getElementById('estadoPerfil').value
  };

  try {
    const res = await fetch(id ? `/api/perfiles/${id}` : '/api/perfiles', {
      method: id ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (res.ok) {
      bootstrap.Modal.getInstance(document.getElementById('modalPerfil')).hide();
      cargarPerfiles();
      showToast('Operación exitosa', 'success');
    } else {
      const err = await res.json();
      alert(err.error || 'Error al guardar');
    }
  } catch (err) { console.error(err); }
}

async function eliminarPerfil(id) {
  if (!confirm('¿Seguro que deseas eliminar este perfil?')) return;
  try {
    await fetch(`/api/perfiles/${id}`, { method: 'DELETE' });
    cargarPerfiles();
  } catch (err) { console.error(err); }
}

window.abrirModalCrearPerfil = function() {
  document.getElementById('formPerfil').reset();
  document.getElementById('perfil_id').value = '';
  new bootstrap.Modal(document.getElementById('modalPerfil')).show();
};

window.editarPerfil = function(id, nombre, permisos, estado) {
  document.getElementById('perfil_id').value = id;
  document.getElementById('nombrePerfil').value = nombre;
  document.getElementById('permisosPerfil').value = permisos;
  document.getElementById('estadoPerfil').value = estado;
  new bootstrap.Modal(document.getElementById('modalPerfil')).show();
};
