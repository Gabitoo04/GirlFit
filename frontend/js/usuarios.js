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
      select.innerHTML = perfiles.map(p => `<option value="${escaparHTML(p.nombre)}">${escaparHTML(p.nombre)}</option>`).join('');
    }
  } catch (e) { console.error(e); }
}

async function cargarUsuarios() {
  try {
    const res = await fetch('/api/usuarios');
    let data = await res.json();
      data = data.filter(u => u.estado !== 'Eliminado');
    window._usuariosData = data;
    const tbody = document.getElementById('tabla-usuarios');
    if (!tbody) return;
    
    if (data.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="text-center">No hay usuarios</td></tr>';
      return;
    }
    
    tbody.innerHTML = data.map(item => `
      <tr>
        <td>${escaparHTML(item.nombre)}</td>
        <td>${escaparHTML(item.correo)}</td>
        <td>${escaparHTML(item.perfil)}</td>
        <td>${escaparHTML(item.dni || '-')}</td>
        <td>${escaparHTML(item.celular || '-')}</td>
        <td><span class="badge bg-${item.estado === 'Activo' ? 'success' : 'secondary'}">${item.estado}</span></td>
        <td>${item.fecha_registro ? new Date(item.fecha_registro).toLocaleDateString() : 'N/A'}</td>
        <td>
          <button class="btn btn-sm btn-outline-primary" data-on-click="editarUsuario" data-args="${accionArgs(item.id)}"><i class="fas fa-edit"></i></button>
          <button class="btn btn-sm btn-outline-danger" data-on-click="eliminarUsuario" data-args="${accionArgs(item.id)}"><i class="fas fa-trash"></i></button>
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
  ponerNombre('nombre', '', '');
  document.getElementById('usuario_id').value = '';
  document.getElementById('pwd-help').style.display = 'none';
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalUsuario')).show();
};

// Recibe solo el id: los datos se toman de la lista cargada (pasarlos en onclick permitía inyectar código)
window.editarUsuario = function(id) {
  const u = (window._usuariosData || []).find(x => x.id === id);
  if (!u) return;
  document.getElementById('usuario_id').value = u.id;
  const partes = dividirNombre(u.nombre);
  ponerNombre('nombre', partes.nombres, partes.apellidos);
  document.getElementById('correo').value = u.correo;
  document.getElementById('perfil').value = u.perfil;
  document.getElementById('usuario_dni').value = u.dni || '';
  document.getElementById('usuario_celular').value = u.celular || '';
  document.getElementById('estado').value = u.estado;
  document.getElementById('pwd-help').style.display = 'block';
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalUsuario')).show();
};
