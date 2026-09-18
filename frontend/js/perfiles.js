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
    
    window._perfilesData = data;
    tbody.innerHTML = data.map(item => `
      <tr>
        <td>${item.id}</td>
        <td>${item.nombre}</td>
        <td>${item.permisos || 'Todos'}</td>
        <td><span class="badge bg-${item.usuarios_asignados > 0 ? 'info' : 'secondary'}">${item.usuarios_asignados} Usuarios</span></td>
        <td>
          <button class="btn btn-sm btn-outline-primary" onclick="editarPerfil(${item.id})"><i class="fas fa-edit"></i></button>
          <button class="btn btn-sm btn-outline-danger" onclick="eliminarPerfil(${item.id})"><i class="fas fa-trash"></i></button>
        </td>
      </tr>`
    ).join('');
  } catch (err) { console.error(err); }
}

async function guardarPerfil(e) {
  e.preventDefault();
  const id = document.getElementById('perfil_id').value;
  
  const checkboxes = document.querySelectorAll('.chk-modulo');
  const modulosArray = [];
  checkboxes.forEach(chk => { if (chk.checked) modulosArray.push(chk.value); });

  const data = {
    nombre: document.getElementById('nombrePerfil').value,
    permisos: document.getElementById('permisosPerfil').value,
    estado: document.getElementById('estadoPerfil').value,
    modulos: JSON.stringify(modulosArray)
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
  const form = document.getElementById('formPerfil');
  if(form) form.reset();
  
  document.getElementById('perfil_id').value = '';
  document.querySelectorAll('.chk-modulo').forEach(chk => chk.checked = false);
  
  const lbl = document.getElementById('modalPerfilLabel');
  if(lbl) lbl.textContent = 'Nuevo Perfil';
  
  new bootstrap.Modal(document.getElementById('modalPerfil')).show();
};

window.editarPerfil = function(id) {
  const p = (window._perfilesData || []).find(x => x.id === id);
  if (!p) return;
  
  document.getElementById('perfil_id').value = p.id;
  document.getElementById('nombrePerfil').value = p.nombre;
  document.getElementById('permisosPerfil').value = p.permisos || '';
  document.getElementById('estadoPerfil').value = p.estado;
  
  // Limpiar checkboxes
  document.querySelectorAll('.chk-modulo').forEach(chk => chk.checked = false);
  
  // Marcar los correspondientes
  
  let mods = [];
  
  if (p.nombre === 'Admin' || p.nombre === 'Administrador') {
    mods = ['Dashboard','Usuarios','Perfiles','Membresías','Pagos','Productos','Rutinas','Gestión de Tienda','Historial Ventas','Configuración'];
  } else if (p.modulos) {
    try {
      mods = typeof p.modulos === 'string' ? JSON.parse(p.modulos) : p.modulos;
    } catch(e) { console.error('Error parsing modulos:', e); }
  }

  if (mods && mods.length > 0) {
    mods.forEach(m => {
      const chk = document.querySelector(`.chk-modulo[value="${m}"]`);
      if (chk) chk.checked = true;
    });
  }

  
  const lbl = document.getElementById('modalPerfilLabel');
  if(lbl) lbl.textContent = 'Editar Perfil';
  
  new bootstrap.Modal(document.getElementById('modalPerfil')).show();
};
