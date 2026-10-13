// =============================================
// GIRL FIT - Módulo Espacios (zona de pesas, cardio...: se publican en la página web con fotos)
// =============================================
let espaciosData = [];
let fotosEspacio = [];   // fotos del formulario abierto (data:image/... o /img/...); la primera es la portada
let fotosCambiadas = false;
const MAX_FOTOS = 6;
const $id = (id) => document.getElementById(id);

// Sedes para el selector del formulario
async function cargarSedesEspacio() {
  try {
    const res = await fetch('/api/sedes');
    const sedes = await res.json();
    if (!res.ok) return;
    $id('esp_sede').innerHTML = '<option value="">Todas / sin sede</option>' +
      sedes.map(s => `<option value="${s.id}">${escaparHTML(s.nombre)}</option>`).join('');
  } catch (e) { /* sin sedes: queda "Todas" */ }
}

async function cargarEspacios() {
  const grid = $id('grid-espacios');
  try {
    const res = await fetch('/api/espacios');
    espaciosData = await res.json();
    if (!res.ok) throw new Error(espaciosData.error || 'No se pudieron cargar los espacios');
    grid.innerHTML = !espaciosData.length
      ? '<div class="col-12 text-center text-muted py-4">Aún no hay espacios registrados</div>'
      : espaciosData.map(e => `
        <div class="col-sm-6 col-lg-4 col-xl-3">
          <div class="table-container h-100 p-0 overflow-hidden d-flex flex-column">
            <div class="position-relative bg-light d-flex align-items-center justify-content-center" style="height:150px;">
              ${e.fotos.length ? `<img src="${escaparHTML(e.fotos[0])}" alt="" style="width:100%;height:100%;object-fit:cover;">` : `<i class="bi ${escaparHTML(e.icono)}" style="font-size:3rem;color:var(--gf-pink);"></i>`}
              <span class="badge bg-dark position-absolute top-0 end-0 m-2"><i class="fas fa-camera me-1"></i>${e.fotos.length}</span>
            </div>
            <div class="p-3 d-flex flex-column flex-grow-1">
              <h6 class="fw-bold mb-1">${escaparHTML(e.nombre)} <span class="badge ${e.estado === 'Activo' ? 'bg-success' : 'bg-secondary'} align-middle">${escaparHTML(e.estado)}</span></h6>
              ${e.sede ? `<div class="small mb-1" style="color:var(--gf-pink);"><i class="fas fa-map-marker-alt me-1"></i>${escaparHTML(e.sede)}</div>` : ''}
              <p class="small text-muted mb-2 flex-grow-1">${escaparHTML(e.descripcion || '')}</p>
              <div>
                <button class="btn btn-sm btn-outline-primary" data-on-click="abrirEspacio" data-args="${accionArgs(e.id)}"><i class="fas fa-edit"></i> Editar</button>
                <button class="btn btn-sm btn-outline-danger" data-on-click="eliminarEspacio" data-args="${accionArgs(e.id)}"><i class="fas fa-trash"></i></button>
              </div>
            </div>
          </div>
        </div>`).join('');
  } catch (err) {
    grid.innerHTML = `<div class="col-12 text-center text-danger py-4">${escaparHTML(err.message)}</div>`;
  }
}

function pintarGaleria() {
  const g = $id('esp_galeria');
  g.innerHTML = !fotosEspacio.length
    ? '<div class="text-muted small">Sin fotos: en la web se mostrará el ícono.</div>'
    : fotosEspacio.map((f, i) => `
      <div class="position-relative border rounded overflow-hidden" style="width:120px;height:90px;">
        <img src="${escaparHTML(f)}" alt="" style="width:100%;height:100%;object-fit:cover;">
        ${i === 0 ? '<span class="badge position-absolute bottom-0 start-0 m-1" style="background:var(--gf-pink);">Portada</span>'
          : `<button type="button" class="btn btn-light btn-sm position-absolute bottom-0 start-0 m-1 py-0 px-1" title="Usar como portada" data-on-click="portadaFotoEspacio" data-args="${accionArgs(i)}"><i class="fas fa-star"></i></button>`}
        <button type="button" class="btn btn-danger btn-sm position-absolute top-0 end-0 m-1 py-0 px-1" title="Quitar" data-on-click="quitarFotoEspacio" data-args="${accionArgs(i)}"><i class="fas fa-times"></i></button>
      </div>`).join('');
}

window.portadaFotoEspacio = function (i) {
  fotosEspacio.unshift(...fotosEspacio.splice(i, 1));
  fotosCambiadas = true;
  pintarGaleria();
};
window.quitarFotoEspacio = function (i) {
  fotosEspacio.splice(i, 1);
  fotosCambiadas = true;
  pintarGaleria();
};

window.abrirEspacio = function (id) {
  const e = espaciosData.find(x => x.id === id) || {};
  $id('formEspacio').reset();
  $id('tituloEspacio').textContent = e.id ? 'Editar espacio' : 'Nuevo espacio';
  $id('esp_id').value = e.id || '';
  $id('esp_nombre').value = e.nombre || '';
  $id('esp_descripcion').value = e.descripcion || '';
  $id('esp_icono').value = e.icono || 'bi-stars';
  $id('esp_icono_vista').className = 'bi ' + $id('esp_icono').value;
  $id('esp_sede').value = e.sede_id || '';
  $id('esp_orden').value = e.orden ?? (espaciosData.length + 1);
  $id('esp_estado').value = e.estado || 'Activo';
  fotosEspacio = [...(e.fotos || [])];
  fotosCambiadas = false;
  pintarGaleria();
  bootstrap.Modal.getOrCreateInstance($id('modalEspacio')).show();
};

window.eliminarEspacio = async function (id) {
  const e = espaciosData.find(x => x.id === id);
  const r = await Swal.fire({ icon: 'warning', title: 'Eliminar espacio', html: `¿Eliminar <b>${escaparHTML(e.nombre)}</b> y sus fotos? Dejará de verse en la web.`, showCancelButton: true, confirmButtonColor: '#d33', confirmButtonText: 'Eliminar', cancelButtonText: 'Cancelar' });
  if (!r.isConfirmed) return;
  const res = await fetch(`/api/espacios/${id}`, { method: 'DELETE' });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) return Swal.fire('Error', d.error || 'No se pudo eliminar', 'error');
  showToast('Espacio eliminado', 'success');
  cargarEspacios();
  cargarSedesEspacio();
};

// Reduce cada foto a 1200 px (JPG) antes de enviarla: se ve nítida en la web y pesa poco
function reducirFoto(archivo) {
  return new Promise((ok, falla) => {
    if (!/^image\/(png|jpeg|webp)$/.test(archivo.type)) return falla(new Error(`"${archivo.name}" no es una imagen PNG, JPG o WEBP.`));
    if (archivo.size > 15 * 1024 * 1024) return falla(new Error(`"${archivo.name}" es muy pesada (máx. 15 MB).`));
    const img = new Image();
    img.onload = () => {
      const lado = 1200, escala = Math.min(1, lado / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * escala); c.height = Math.round(img.height * escala);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      ok(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => falla(new Error(`No se pudo leer "${archivo.name}".`));
    img.src = URL.createObjectURL(archivo);
  });
}

document.addEventListener('DOMContentLoaded', () => {
  cargarEspacios();
  $id('esp_icono').addEventListener('change', (e) => { $id('esp_icono_vista').className = 'bi ' + e.target.value; });

  $id('esp_fotos').addEventListener('change', async (ev) => {
    const archivos = [...ev.target.files];
    ev.target.value = '';
    const libres = MAX_FOTOS - fotosEspacio.length;
    if (archivos.length > libres) Swal.fire('Fotos', `Se pueden tener hasta ${MAX_FOTOS} fotos: se agregarán ${Math.max(libres, 0)}.`, 'info');
    $id('esp_guardar').disabled = true;
    try {
      for (const a of archivos.slice(0, Math.max(libres, 0))) {
        try { fotosEspacio.push(await reducirFoto(a)); fotosCambiadas = true; } catch (e) { Swal.fire('Foto', e.message, 'warning'); }
      }
    } finally {
      $id('esp_guardar').disabled = false;
      pintarGaleria();
    }
  });

  $id('formEspacio').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = $id('esp_id').value;
    const datos = {
      nombre: $id('esp_nombre').value, descripcion: $id('esp_descripcion').value, icono: $id('esp_icono').value,
      sede_id: $id('esp_sede').value, orden: $id('esp_orden').value, estado: $id('esp_estado').value
    };
    if (fotosCambiadas || !id) datos.fotos = fotosEspacio; // al editar sin tocar fotos no se reenvían
    $id('esp_guardar').disabled = true;
    try {
      const res = await fetch(id ? `/api/espacios/${id}` : '/api/espacios', { method: id ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return Swal.fire('Revisa los datos', d.error || 'No se pudo guardar', 'warning');
      bootstrap.Modal.getInstance($id('modalEspacio')).hide();
      showToast('Espacio guardado', 'success');
      cargarEspacios();
    } finally {
      $id('esp_guardar').disabled = false;
    }
  });
});
