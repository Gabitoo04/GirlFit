document.addEventListener('DOMContentLoaded', () => {
  cargarPerfiles();
  cargarOpcionesGlobales();
  const form = document.getElementById('formPerfil');
  if (form) form.addEventListener('submit', guardarPerfil);
});

let todasLasOpciones = [];

async function cargarOpcionesGlobales() {
  try {
    const res = await fetch('/api/perfiles/opciones');
    todasLasOpciones = await res.json();
  } catch (e) {
    console.error("Error cargando opciones", e);
  }
}

function renderizarCheckboxesOpciones(opcionesSeleccionadas = [], isAdmin = false) {
  const container = document.getElementById('modulos-container-permisos');
  if (!container) return;
  
  if (todasLasOpciones.length === 0) {
    container.innerHTML = '<div class="col-12 text-center text-muted"><small>No hay opciones disponibles</small></div>';
    return;
  }
  
  container.innerHTML = todasLasOpciones.map(opc => {
    // opcionesSeleccionadas es un arreglo de objetos de opciones devueltas por la BD, o un array vacio si es nuevo
    const estaSeleccionado = opcionesSeleccionadas.some(os => os.id === opc.id);
    const disableAttr = isAdmin ? 'disabled' : '';
    return `
      <div class="col-6 mb-2">
        <div class="form-check">
          <input class="form-check-input chk-modulo" type="checkbox" id="chk-opc-${opc.id}" value="${opc.id}" ${estaSeleccionado ? 'checked' : ''} ${disableAttr}>
          <label class="form-check-label" for="chk-opc-${opc.id}">
            <i class="${opc.icono} me-1"></i> ${escaparHTML(opc.nombre)}
          </label>
        </div>
      </div>
    `;
  }).join('');
}

async function cargarPerfiles() {
  try {
    const res = await fetch('/api/perfiles');
    let data = await res.json();
      data = data.filter(p => p.estado !== 'Eliminado');
    const tbody = document.getElementById('tabla-perfiles');
    if (!tbody) return;
    
    if (data.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="text-center">No hay perfiles</td></tr>';
      return;
    }
    
    window._perfilesData = data;
    tbody.innerHTML = data.map(item => {
      // item.opciones is an array of Option objects
      const tieneOpciones = item.opciones && item.opciones.length > 0;
      const countOpciones = tieneOpciones ? item.opciones.length : 0;
      return `
      <tr>
        <td>${item.id}</td>
        <td>${escaparHTML(item.nombre)}</td>
        <td>${escaparHTML(item.descripcion || '-')}</td>
        <td><span class="badge bg-info">${countOpciones} Accesos</span></td>
        <td>
          <button class="btn btn-sm btn-outline-warning" title="Permisos" data-on-click="abrirModalPermisos" data-args="${accionArgs(item.id)}"><i class="fas fa-key"></i></button>
          <button class="btn btn-sm btn-outline-primary" title="Editar" data-on-click="editarPerfil" data-args="${accionArgs(item.id)}"><i class="fas fa-edit"></i></button>
          ${item.nombre === 'Admin'
            ? `<button class="btn btn-sm btn-outline-secondary" title="El perfil Admin no puede eliminarse" disabled><i class="fas fa-lock"></i></button>`
            : `<button class="btn btn-sm btn-outline-danger" title="Eliminar" data-on-click="eliminarPerfil" data-args="${accionArgs(item.id)}"><i class="fas fa-trash"></i></button>`
          }
        </td>
      </tr>`;
    }).join('');
  } catch (err) { console.error(err); }
}

async function guardarPerfil(e) {
  e.preventDefault();
  const id = document.getElementById('perfil_id').value;
  
  const data = {
    nombre: document.getElementById('nombrePerfil').value,
    descripcion: document.getElementById('permisosPerfil').value,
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
      Swal.fire('Atención', err.error || 'Error al guardar', 'info');
    }
  } catch (err) { console.error(err); }
}

async function eliminarPerfil(id) {
  const confirmResult = await Swal.fire({
        title: 'Confirmación',
        text: '¿Seguro que deseas eliminar este perfil?',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: 'var(--gf-pink)',
        cancelButtonColor: '#6c757d',
        confirmButtonText: 'Sí, continuar',
        cancelButtonText: 'Cancelar'
    });
    if (!confirmResult.isConfirmed) return;
  try {
      const res = await fetch(`/api/perfiles/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        const errorData = await res.json();
        Swal.fire('Atención', errorData.error || 'No se pudo eliminar', 'warning');
        return;
      }
      Swal.fire('Eliminado', 'Se ha eliminado correctamente', 'success');
      cargarPerfiles();
    } catch (err) { 
      console.error(err);
      Swal.fire('Error', 'Error de conexión', 'error');
    }
}

window.abrirModalCrearPerfil = function() {
  const form = document.getElementById('formPerfil');
  if(form) form.reset();
  
  document.getElementById('perfil_id').value = '';
  
  // Renderizar checkboxes vacíos
  
  
  const lbl = document.getElementById('modalPerfilLabel');
  if(lbl) lbl.textContent = 'Nuevo Perfil';
  
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalPerfil')).show();
};

window.editarPerfil = function(id) {
  const p = (window._perfilesData || []).find(x => x.id === id);
  if (!p) return;
  
  document.getElementById('perfil_id').value = p.id;
  document.getElementById('nombrePerfil').value = p.nombre;
  document.getElementById('permisosPerfil').value = p.descripcion || '';
  document.getElementById('estadoPerfil').value = p.estado;
  
  // Renderizar checkboxes con las opciones marcadas del perfil
  
  
  const lbl = document.getElementById('modalPerfilLabel');
  if(lbl) lbl.textContent = 'Editar Perfil';
  
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalPerfil')).show();
};

// =====================================
// MANEJO DE PERMISOS
// =====================================
window.abrirModalPermisos = function(id) {
  try {
    
  const perfil = window._perfilesData.find(p => p.id == id);
  if (!perfil) {
  Swal.fire({ icon: 'info', title: 'El perfil no se encuentra en memoria.', confirmButtonColor: '#f192b9' });
  return;
}
  
  document.getElementById('permisos_perfil_id').value = id;
  document.getElementById('modalPermisosLabel').innerHTML = `<i class="fas fa-key text-warning me-2"></i> Permisos: ${escaparHTML(perfil.nombre)}`;
  
  const isAdmin = perfil.nombre === 'Admin';
  renderizarCheckboxesOpciones(perfil.opciones || [], isAdmin);
  
  // Bloquear botón de guardar si es Admin
  const btnGuardar = document.querySelector('#formPermisos button[type="submit"]');
  if(btnGuardar) {
    btnGuardar.disabled = isAdmin;
    if(isAdmin) {
      btnGuardar.textContent = "Bloqueado";
    } else {
      btnGuardar.textContent = "Guardar Permisos";
    }
  }

  const myModal = bootstrap.Modal.getOrCreateInstance(document.getElementById('modalPermisos'));
  
    myModal.show();
  } catch (err) {
    Swal.fire({ icon: 'error', title: 'Error al abrir modal', text: err.message, confirmButtonColor: '#f192b9' });
  }

};

document.addEventListener('DOMContentLoaded', () => {
  const f = document.getElementById('formPermisos');
  if(f) {
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = document.getElementById('permisos_perfil_id').value;
      
      const checkboxes = document.querySelectorAll('.chk-modulo');
      const opcionesArray = [];
      checkboxes.forEach(chk => { 
        if (chk.checked) opcionesArray.push(parseInt(chk.value)); 
      });
      
      const perfil = window._perfilesData.find(p => p.id === parseInt(id));
      
      const data = {
        nombre: perfil.nombre,
        descripcion: perfil.descripcion,
        estado: perfil.estado,
        opciones: opcionesArray
      };
      
      try {
        const res = await fetch(`/api/perfiles/${id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data)
        });
        const result = await res.json();
        if (result.success) {
          Swal.fire('Atención', 'Permisos guardados correctamente', 'success');
          bootstrap.Modal.getInstance(document.getElementById('modalPermisos')).hide();
          cargarPerfiles();
        } else {
          Swal.fire('Atención', result.error || 'Error al guardar permisos', 'error');
        }
      } catch (err) {
        console.error(err);
        Swal.fire('Error', 'Hubo un error al guardar los permisos', 'error');
      }
    });
  }
});
