// =============================================
// GIRL FIT - Módulo de Membresías
// =============================================

document.addEventListener('DOMContentLoaded', () => {
  cargarMembresias();
  if (typeof cargarCatalogo === 'function') cargarCatalogo(); // Cargar planes al inicio
  cargarUsuariosSelect('membresia_usuario');
  const form = document.getElementById('formMembresia');
  if (form) form.addEventListener('submit', guardarMembresia);
  
  // Fecha de inicio por defecto: hoy
  const hoy = new Date().toISOString().split('T')[0];
  const inicioInput = document.getElementById('membresia_inicio');
  if (inicioInput) {
    inicioInput.value = hoy;
    actualizarPlan();
  }
});

async function cargarUsuariosSelect(selectId) {
  try {
    const res = await fetch('/api/clientes');
    const data = await res.json();
    const select = document.getElementById(selectId);
    if (!select) return;
    const opts = data.filter(u => u.estado === 'Activo').map(u =>
      `<option value="${u.id}">${escaparHTML(u.nombre)} (${escaparHTML(u.correo)})</option>`
    ).join('');
    select.innerHTML = '<option value="">Selecciona un cliente...</option>' + opts;
  } catch (e) { console.error(e); }
}

// Listado paginado: la búsqueda (clienta, DNI, membresía, estado) se hace en el servidor
let listadoMembresias = null;
async function cargarMembresias() {
  if (!listadoMembresias) listadoMembresias = crearListadoPaginado({ url: '/api/membresias', buscadorId: 'buscador-membresias', contenedorId: 'paginacion-membresias', pintar: pintarMembresias });
  try { await listadoMembresias.recargar(); } catch (err) { console.error(err); showToast(err.message, 'error'); }
}

function pintarMembresias(data) {
  try {
    const tbody = document.getElementById('tabla-membresias');
    if (!tbody) return;

    if (data.length === 0) {
      window._membresiasData = [];
      tbody.innerHTML = '<tr><td colspan="8" class="text-center">No se encontraron membresías</td></tr>';
      return;
    }

    window._membresiasData = data;

    // Validar si es cliente o admin
    const esCliente = (window.userSessionProfile === 'Usuario' || window.userSessionProfile === 'Cliente');
    
    if (esCliente) {
      document.getElementById('admin-view').style.display = 'none';
      const btnNuevo = document.querySelector('button[data-on-click="abrirModalCrearMembresia"]');
      if(btnNuevo) btnNuevo.style.display = 'none';
      const buscador = document.querySelector('.input-group');
      if(buscador) buscador.style.display = 'none';
      
      document.getElementById('cliente-view').style.display = 'block';
      
      // Buscar la membresía más reciente
      if (data.length > 0) {
        const m = data[0]; // La primera es la más reciente
        document.getElementById('vip-tipo').textContent = m.tipo;
        document.getElementById('vip-estado').textContent = m.estado.toUpperCase();
        document.getElementById('vip-nombre').textContent = (m.Cliente ? m.Cliente.nombre : (m.cliente_nombre || 'Desconocido'));
        
        const fInicio = fechaCorta(m.fecha_inicio);
        const fFin = fechaCorta(m.fecha_vencimiento);
        document.getElementById('vip-fechas').textContent = `${fInicio} al ${fFin}`;
        
        const diasRestantes = diasHasta(m.fecha_vencimiento);
        document.getElementById('vip-dias').textContent = diasRestantes > 0 ? diasRestantes : 0;
        
        if (diasRestantes <= 0 || m.estado === 'Vencida') {
          document.getElementById('vip-estado').classList.replace('bg-dark', 'bg-danger');
          document.getElementById('vip-estado').textContent = 'VENCIDA';
        }
      }
    } else {

    }
    window._membresiasData = data;
    tbody.innerHTML = data.map(m => {
      const inicio = fechaCorta(m.fecha_inicio);
      const vence = fechaCorta(m.fecha_vencimiento);
      const diasRestantes = diasHasta(m.fecha_vencimiento);
      const g = m.congelamiento;
      const congeladaHoy = g && g.desde <= hoyTexto() && g.hasta >= hoyTexto();

      let badgeClass = 'bg-success';
      let estadoLabel = m.estado;
      if (m.estado === 'Vencida' || diasRestantes < 0) badgeClass = 'bg-danger';
      else if (m.estado === 'Cancelada') badgeClass = 'bg-secondary';
      else if (congeladaHoy) { badgeClass = 'bg-info text-dark'; estadoLabel = 'Congelada'; }
      else if (diasRestantes <= 7) badgeClass = 'bg-warning text-dark';

      const infoCongelamiento = g
        ? `<br><small class="text-info fw-bold"><i class="fas fa-snowflake"></i> ${congeladaHoy ? 'Congelada' : 'Congelamiento programado'}: ${fechaCorta(g.desde)} al ${fechaCorta(g.hasta)}</small>`
        : '';
      const puedeCongelar = m.estado === 'Activa' && diasRestantes >= 0 && !g;
      const nombre = m.Cliente ? m.Cliente.nombre : (m.cliente_nombre || 'Desconocido');
      const correo = (m.Cliente ? m.Cliente.correo : m.cliente_correo) || '';

      return `<tr>
        <td>${m.id}</td>
        <td><strong>${escaparHTML(nombre)}</strong><br><small class="text-muted">${escaparHTML(correo)}</small></td>
        <td><span class="badge" style="background-color: var(--gf-pink); color: #333;">${escaparHTML(m.tipo)}</span></td>
        <td>S/. ${Number(m.precio).toFixed(2)}</td>
        <td>${inicio}</td>
        <td>${vence}${diasRestantes >= 0 && m.estado === 'Activa' ? '<br><small class="text-muted">' + diasRestantes + ' días restantes</small>' : ''}${infoCongelamiento}</td>
        <td><span class="badge ${badgeClass}">${escaparHTML(estadoLabel)}</span></td>
        <td class="admin-action-col text-nowrap">
          <a class="btn btn-sm btn-outline-success" href="pagos?renovar=${m.cliente_id}" title="Renovar (cobra y extiende en una sola operación)"><i class="fas fa-sync-alt"></i></a>
          ${puedeCongelar ? `<button class="btn btn-sm btn-outline-info" data-on-click="congelarMembresia" data-args="${accionArgs(m.id)}" title="Congelar (pausar) la membresía"><i class="fas fa-snowflake"></i></button>` : ''}
          ${g ? `<button class="btn btn-sm btn-info text-dark" data-on-click="terminarCongelamiento" data-args="${accionArgs(g.id, m.id)}" title="Terminar el congelamiento"><i class="fas fa-play"></i></button>` : ''}
          <button class="btn btn-sm btn-outline-primary" data-on-click="editarMembresia" data-args="${accionArgs(m.id)}"><i class="fas fa-edit"></i></button>
          <button class="btn btn-sm btn-outline-danger" data-on-click="eliminarMembresia" data-args="${accionArgs(m.id)}"><i class="fas fa-trash"></i></button>
        </td>
      </tr>`;
    }).join('');
  } catch (err) { console.error(err); }
}

window.actualizarPlan = function() {
  const precios = {
    'Plan interdiario': 70,
    'Mensualidad': 100,
    'Plan 2 meses': 180,
    'Plan 3 meses': 260
  };
  const tipo = document.getElementById('membresia_tipo')?.value;
  const precioInput = document.getElementById('membresia_precio');
  const idInput = document.getElementById('membresia_id')?.value;
  
  if (tipo && precios[tipo] && !idInput) {
    precioInput.value = precios[tipo];
  }
  calcularVencimiento();
};

window.calcularVencimiento = function() {
    const inicio = document.getElementById('membresia_inicio').value;
    const tipo = document.getElementById('membresia_tipo').value;
    if (!inicio || !tipo) return;
    
    const fecha = new Date(inicio + 'T00:00:00');
    
    // Sumar meses calendarios exactos
    if (tipo === 'Mensual') fecha.setMonth(fecha.getMonth() + 1);
    else if (tipo === 'Trimestral') fecha.setMonth(fecha.getMonth() + 3);
    else if (tipo === 'Semestral') fecha.setMonth(fecha.getMonth() + 6);
    else if (tipo === 'Anual') fecha.setFullYear(fecha.getFullYear() + 1);
    
    document.getElementById('membresia_vencimiento').value = fecha.toISOString().split('T')[0];
}

async function guardarMembresia(e) {
  e.preventDefault();
  const id = document.getElementById('membresia_id').value;
  const data = {
    cliente_id: document.getElementById('membresia_usuario').value,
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
      bootstrap.Modal.getOrCreateInstance(document.getElementById('modalMembresia')).hide();
      cargarMembresias();
      if(typeof showToast === 'function') {
        showToast(id ? 'Membresía actualizada correctamente' : 'Membresía creada correctamente', 'success');
      } else {
        Swal.fire('Atención', 'Membresía guardada correctamente', 'info');
      }
    } else {
      const err = await res.json();
      if(typeof showToast === 'function') { showToast(err.error || 'Error al guardar', 'error'); }
      else { Swal.fire('Atención', err.error || 'Error al guardar', 'info'); }
    }
  } catch (err) { 
    if(typeof showToast === 'function') { showToast('Error de conexión', 'error'); }
  }
}

async function eliminarMembresia(id) {
  const confirmResult = await Swal.fire({
        title: 'Confirmación',
        text: '¿Eliminar esta membresía?',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: 'var(--gf-pink)',
        cancelButtonColor: '#6c757d',
        confirmButtonText: 'Sí, continuar',
        cancelButtonText: 'Cancelar'
    });
    if (!confirmResult.isConfirmed) return;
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
  actualizarPlan();
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalMembresia')).show();
};

window.editarMembresia = function(id) {
  const m = (window._membresiasData || []).find(x => x.id === id);
  if (!m) return;
  document.getElementById('membresia_id').value = m.id;
  document.getElementById('membresia_usuario').value = m.cliente_id;
  document.getElementById('membresia_tipo').value = m.tipo;
  document.getElementById('membresia_precio').value = m.precio;
  document.getElementById('membresia_inicio').value = m.fecha_inicio?.split('T')[0] || '';
  document.getElementById('membresia_vencimiento').value = m.fecha_vencimiento?.split('T')[0] || '';
  document.getElementById('membresia_estado').value = m.estado;
  document.getElementById('membresia_obs').value = m.observaciones || '';
  document.getElementById('modalMembresiaLabel').textContent = 'Editar Membresía';
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalMembresia')).show();
};



// ==========================================
// GESTOR DE PLANES (CATÁLOGO)
// ==========================================
let catalogoPlanes = [];

window.abrirGestorPlanes = async function() {
  await cargarCatalogo();
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalGestorPlanes')).show();
};

async function cargarCatalogo() {
  try {
    const res = await fetch('/api/catalogo');
    catalogoPlanes = await res.json();
    const grid = document.getElementById('grid-planes');
    
    if (catalogoPlanes.length === 0) {
      grid.innerHTML = '<div class="col-12 text-center text-muted">No hay planes registrados.</div>';
      return;
    }
    
    grid.innerHTML = catalogoPlanes.map(plan => {
      const beneficiosHtml = (plan.beneficios || '').split('\n').map(b => `<li class="small"><i class="fas fa-check text-success me-1"></i> ${b}</li>`).join('');
      return `
      <div class="col-md-6 mb-3">
        <div class="card h-100 shadow-sm border">
          <div class="card-body">
            <h5 class="card-title fw-bold text-dark">
              ${escaparHTML(plan.nombre)} 
              ${plan.estado === 'Inactivo' ? '<span class="badge bg-danger fs-6 ms-2">Inactivo</span>' : ''}
            </h5>
            <h4 class="mb-3" style="color: var(--gf-pink) !important; font-weight: bold;">${plan.en_oferta ? `<span class="text-muted text-decoration-line-through fs-6 me-2">S/. ${parseFloat(plan.precio).toFixed(2)}</span>` : ''}S/. ${parseFloat(plan.precio_vigente ?? plan.precio).toFixed(2)}</h4>
            ${plan.en_oferta ? `<span class="badge bg-success mb-2 me-1">Oferta${plan.oferta_hasta ? ' hasta ' + plan.oferta_hasta.split('-').reverse().join('/') : ''}</span>` : (plan.precio_oferta ? '<span class="badge bg-light text-muted border mb-2 me-1">Oferta vencida</span>' : '')}
            <span class="badge bg-secondary mb-2">${plan.duracion_dias} Días</span>
            <ul class="list-unstyled text-dark mt-2 mb-3">
              ${beneficiosHtml}
            </ul>
            <button class="btn btn-sm btn-gym text-white fw-bold w-100" data-on-click="editarPlan" data-args="${accionArgs(plan.id)}">
              <i class="fas fa-edit me-1"></i> Editar Precio/Detalles
            </button>
          </div>
        </div>
      </div>
    `}).join('');
    
    // Actualizar también el select de "Nueva Membresía" con los planes actualizados
    const selectTipo = document.getElementById('membresia_tipo');
    if (selectTipo && selectTipo.options.length > 0) { // Si existe en la vista
      const valActual = selectTipo.value;
      selectTipo.innerHTML = catalogoPlanes.filter(p => p.estado !== 'Inactivo').map(p => `<option value="${escaparHTML(p.nombre)}" data-precio="${p.precio_vigente ?? p.precio}" data-dias="${p.duracion_dias}">${escaparHTML(p.nombre)} (S/. ${Number(p.precio_vigente ?? p.precio).toFixed(2)}${p.en_oferta ? ' oferta' : ''})</option>`).join('');
      if(valActual) selectTipo.value = valActual;
    }
    
  } catch (error) { console.error('Error cargando planes:', error); }
}

window.editarPlan = function(id) {
  const plan = catalogoPlanes.find(p => p.id === id);
  if (!plan) return;
  
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalGestorPlanes')).hide();
  
  document.getElementById('plan_id').value = plan.id;
  document.getElementById('plan_nombre').value = plan.nombre;
  document.getElementById('plan_precio').value = plan.precio;
  document.getElementById('plan_precio_oferta').value = plan.precio_oferta || '';
  document.getElementById('plan_oferta_hasta').value = plan.oferta_hasta || '';
  
    
    const planDias = plan.duracion_dias || 30;
    const selectMeses = document.getElementById('plan_meses');
    if (selectMeses) {
      const options = Array.from(selectMeses.options).map(o => parseInt(o.value));
      const closest = options.reduce((prev, curr) => Math.abs(curr - planDias) < Math.abs(prev - planDias) ? curr : prev);
      selectMeses.value = closest;
    }

  document.getElementById('plan_beneficios').value = plan.beneficios || '';
  document.getElementById('plan_estado').value = plan.estado || 'Activo';
  document.querySelector('#modalEditarPlan .modal-title').textContent = 'Editar Membresía (Catálogo)';
  
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalEditarPlan')).show();
};

window.volverGestorPlanes = function() {
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalEditarPlan')).hide();
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalGestorPlanes')).show();
};

document.addEventListener('DOMContentLoaded', () => {
  const formPlan = document.getElementById('formPlan');
  if (formPlan) {
    formPlan.addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = document.getElementById('plan_id').value;
      
        
        const calculoDias = parseInt(document.getElementById('plan_meses').value) || 30;

        const data = {
          nombre: document.getElementById('plan_nombre').value,
          precio: document.getElementById('plan_precio').value,
          precio_oferta: document.getElementById('plan_precio_oferta').value || null,
          oferta_hasta: document.getElementById('plan_oferta_hasta').value || null,
          duracion_dias: calculoDias,
          beneficios: document.getElementById('plan_beneficios').value,
          estado: document.getElementById('plan_estado').value
        };
      
      try {
        const method = id ? 'PUT' : 'POST';
        const url = id ? `/api/catalogo/${id}` : '/api/catalogo';
        
        const res = await fetch(url, {
          method: method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data)
        });
        if (res.ok) {
          volverGestorPlanes();
          cargarCatalogo(); // Recargar grid
          showToast('Membresía del catálogo actualizada', 'success');
        } else {
          Swal.fire('Atención', 'Error guardando plan', 'info');
        }
      } catch (err) { console.error(err); }
    });
  }
});

// Modificar "actualizarPlan" para leer los data-attributes dinámicos del select
window.actualizarPlan = function() {
  const select = document.getElementById('membresia_tipo');
  const option = select.options[select.selectedIndex];
  if (!option) return;
  
  const precio = parseFloat(option.getAttribute('data-precio') || 0);
  const dias = parseInt(option.getAttribute('data-dias') || 30);
  
  document.getElementById('membresia_precio').value = precio.toFixed(2);
  
  const inicio = document.getElementById('membresia_inicio').value;
  if (inicio) {
    const fecha = new Date(inicio);
    fecha.setDate(fecha.getDate() + dias);
    document.getElementById('membresia_vencimiento').value = fecha.toISOString().split('T')[0];
  }
};


window.abrirCrearPlan = function() {
  document.getElementById('formPlan').reset();
  document.getElementById('plan_id').value = '';
  document.getElementById('plan_estado').value = 'Activo';
  document.querySelector('#modalEditarPlan .modal-title').textContent = 'Crear Nueva Membresía (Catálogo)';
  
  // Ocultar gestor si estuviera abierto y mostrar el formulario
  const gestor = bootstrap.Modal.getOrCreateInstance(document.getElementById('modalGestorPlanes'));
  if (gestor) gestor.hide();
  
  bootstrap.Modal.getOrCreateInstance(document.getElementById('modalEditarPlan')).show();
};

// =============================================
// FECHAS (las de la BD llegan como 'AAAA-MM-DD': no usar new Date(texto), que las toma en UTC
// y en Perú las muestra un día antes)
// =============================================
function hoyTexto() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function fechaCorta(texto) {
  if (!texto) return '-';
  return String(texto).slice(0, 10).split('-').reverse().join('/');
}
function diasHasta(texto) {
  if (!texto) return 0;
  const [a, m, d] = String(texto).slice(0, 10).split('-').map(Number);
  const [ha, hm, hd] = hoyTexto().split('-').map(Number);
  return Math.round((Date.UTC(a, m - 1, d) - Date.UTC(ha, hm - 1, hd)) / 86400000);
}

// =============================================
// CONGELAMIENTO (pausa por viaje, lesión, etc.)
// =============================================
window.congelarMembresia = async function(id) {
  const m = (window._membresiasData || []).find(x => x.id === id);
  if (!m) return;
  const nombre = m.Cliente ? m.Cliente.nombre : (m.cliente_nombre || '');
  const r = await Swal.fire({
    title: 'Congelar membresía',
    html: `<p class="mb-2"><strong>${escaparHTML(nombre)}</strong> · ${escaparHTML(m.tipo)}<br><small class="text-muted">Vence el ${fechaCorta(m.fecha_vencimiento)}</small></p>
      <div class="text-start">
        <label class="form-label small fw-bold mb-1">Desde</label>
        <input type="date" id="cong_desde" class="form-control mb-2" value="${hoyTexto()}" min="${hoyTexto()}" max="${String(m.fecha_vencimiento).slice(0, 10)}">
        <label class="form-label small fw-bold mb-1">Días a congelar</label>
        <input type="number" id="cong_dias" class="form-control mb-2" min="1" max="60" value="7">
        <label class="form-label small fw-bold mb-1">Motivo</label>
        <input type="text" id="cong_motivo" class="form-control" placeholder="Ej.: viaje, lesión...">
        <small class="text-muted d-block mt-2">Durante esos días no podrá ingresar, y el vencimiento se correrá la misma cantidad de días.</small>
      </div>`,
    showCancelButton: true,
    confirmButtonText: 'Congelar',
    cancelButtonText: 'Cancelar',
    focusConfirm: false,
    preConfirm: () => {
      const datos = {
        desde: document.getElementById('cong_desde').value,
        dias: parseInt(document.getElementById('cong_dias').value, 10),
        motivo: document.getElementById('cong_motivo').value.trim()
      };
      if (!datos.dias || datos.dias < 1) { Swal.showValidationMessage('Indica cuántos días'); return false; }
      if (datos.motivo.length < 3) { Swal.showValidationMessage('Indica el motivo'); return false; }
      return datos;
    }
  });
  if (!r.isConfirmed) return;
  try {
    const res = await fetch(`/api/membresias/${id}/congelar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(r.value) });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || 'No se pudo congelar');
    Swal.fire('Membresía congelada', `Del ${fechaCorta(d.desde)} al ${fechaCorta(d.hasta)}. Nuevo vencimiento: <b>${fechaCorta(d.nuevoVencimiento)}</b>`, 'success');
    cargarMembresias();
  } catch (e) {
    Swal.fire('Error', e.message, 'error');
  }
};

window.terminarCongelamiento = async function(congelamientoId, membresiaId) {
  const m = (window._membresiasData || []).find(x => x.id === membresiaId);
  const g = m && m.congelamiento;
  const r = await Swal.fire({
    title: 'Terminar congelamiento',
    html: g ? `Congelada del ${fechaCorta(g.desde)} al ${fechaCorta(g.hasta)}.<br>La clienta podrá ingresar desde hoy y se descontarán los días que no usó.` : '',
    icon: 'question',
    showCancelButton: true,
    confirmButtonText: 'Terminar ahora',
    cancelButtonText: 'Cancelar'
  });
  if (!r.isConfirmed) return;
  try {
    const res = await fetch(`/api/membresias/congelamientos/${congelamientoId}/terminar`, { method: 'POST' });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || 'No se pudo terminar');
    Swal.fire('Listo', `Se devolvieron ${d.diasDevueltos} día(s). Nuevo vencimiento: <b>${fechaCorta(d.nuevoVencimiento)}</b>`, 'success');
    cargarMembresias();
  } catch (e) {
    Swal.fire('Error', e.message, 'error');
  }
};
