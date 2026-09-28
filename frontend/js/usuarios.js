document.addEventListener('DOMContentLoaded', () => {
  cargarUsuarios();
  cargarOpcionesPerfiles();
  
  const form = document.getElementById('formUsuario');
  if (form) form.addEventListener('submit', guardarUsuario);
});

async function cargarOpcionesPerfiles() {
  try {
    const res = await fetch('/api/perfiles');
    const perfiles = await res.json();
    const select = document.getElementById('perfil');
    if (select) {
      select.innerHTML = perfiles.map(p => `<option value="${p.nombre}">${p.nombre}</option>`).join('');
    }
  } catch (e) { console.error(e); }
}

async function cargarUsuarios() {
  try {
    const res = await fetch('/api/usuarios');
    let data = await res.json();
      data = data.filter(u => u.estado !== 'Eliminado');
    const tbody = document.getElementById('tabla-usuarios');
    if (!tbody) return;
    
    if (data.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="text-center">No hay usuarios</td></tr>';
      return;
    }
    
    tbody.innerHTML = data.map(item => `
      <tr>
        <td>${item.nombre}</td>
        <td>${item.correo}</td>
        <td>${item.perfil}</td>
        <td>${item.dni || '-'}</td>
        <td>${item.celular || '-'}</td>
        <td><span class="badge bg-${item.estado === 'Activo' ? 'success' : 'secondary'}">${item.estado}</span></td>
        <td>${item.fecha_registro ? new Date(item.fecha_registro).toLocaleDateString() : 'N/A'}</td>
        <td>
          <button class="btn btn-sm btn-outline-primary" onclick="editarUsuario(${item.id}, '${item.nombre}', '${item.correo}', '${item.perfil}', '${item.estado}', '${item.dni || ''}', '${item.celular || ''}')"><i class="fas fa-edit"></i></button>
          <button class="btn btn-sm btn-outline-danger" onclick="eliminarUsuario(${item.id})"><i class="fas fa-trash"></i></button>
        </td>
      </tr>
    `).join('');
  } catch (err) {
    console.error(err);
  }
}

async function guardarUsuario(e) {
  e.preventDefault();
  const id = document.getElementById('usuario_id').value;
  const data = {
    nombre: document.getElementById('nombre').value,
    correo: document.getElementById('correo').value,
    perfil: document.getElementById('perfil').value,
      dni: document.getElementById('usuario_dni').value,
      celular: document.getElementById('usuario_celular').value,
    estado: document.getElementById('estado').value
  };
    const nombreRegex = /^[a-zA-ZáéíóúÁÉÍÓÚñÑ\s]+$/;
  if (!nombreRegex.test(data.nombre)) {
    showToast('El nombre solo puede contener letras y espacios', 'error');
    return;
  }

  const pwd = document.getElementById('password').value;
  if (pwd) data.password = pwd;

  try {
    const res = await fetch(id ? `/api/usuarios/${id}` : '/api/usuarios', {
      method: id ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (res.ok) {
      bootstrap.Modal.getInstance(document.getElementById('modalUsuario')).hide();
      cargarUsuarios();
    } else { const responseData = await res.json(); showToast(responseData.error || 'Error al guardar', 'error'); }
  } catch (err) { console.error(err); }
}

async function eliminarUsuario(id) {
  const confirmResult = await Swal.fire({
        title: 'Confirmación',
        text: '¿Seguro que deseas eliminar este usuario?',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: 'var(--gf-pink)',
        cancelButtonColor: '#6c757d',
        confirmButtonText: 'Sí, continuar',
        cancelButtonText: 'Cancelar'
    });
    if (!confirmResult.isConfirmed) return;
  try {
      const res = await fetch(`/api/usuarios/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        const errorData = await res.json();
        Swal.fire('Atención', errorData.error || 'No se pudo eliminar', 'warning');
        return;
      }
      Swal.fire('Eliminado', 'Se ha eliminado correctamente', 'success');
      cargarUsuarios();
    } catch (err) { 
      console.error(err);
      Swal.fire('Error', 'Error de conexión', 'error');
    }
}

window.abrirModalCrear = function() {
  document.getElementById('formUsuario').reset();
  document.getElementById('usuario_id').value = '';
  document.getElementById('pwd-help').style.display = 'none';
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalUsuario')).show();
};

window.editarUsuario = function(id, nombre, correo, perfil, estado, dni, celular) {
  document.getElementById('usuario_id').value = id;
  document.getElementById('nombre').value = nombre;
  document.getElementById('correo').value = correo;
  document.getElementById('perfil').value = perfil;
    document.getElementById('usuario_dni').value = dni;
    document.getElementById('usuario_celular').value = celular;
  document.getElementById('estado').value = estado;
  document.getElementById('pwd-help').style.display = 'block';
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalUsuario')).show();
};
