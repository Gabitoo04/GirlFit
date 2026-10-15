// =============================================
// GIRL FIT - Módulo Entrenadoras (se publican en la página web)
// =============================================
let entrenadorasData = [];
let fotoActual = undefined; // undefined = no cambiar; null = quitar; 'data:...' = nueva
const $id = (id) => document.getElementById(id);

function pintarFoto(src) {
  $id('ent_foto_vista').innerHTML = src ? `<img src="${escaparHTML(src)}" style="width:100%;height:100%;object-fit:cover;">` : '<i class="fas fa-user fa-2x text-muted"></i>';
}

async function cargarEntrenadoras() {
  const grid = $id('grid-entrenadoras');
  try {
    const [rE, rS] = await Promise.all([fetch('/api/entrenadoras'), fetch('/api/sedes')]);
    entrenadorasData = await rE.json();
    const sedes = rS.ok ? await rS.json() : [];
    if (!rE.ok) throw new Error(entrenadorasData.error || 'No se pudieron cargar las entrenadoras');
    $id('ent_sede').innerHTML = '<option value="">Sin sede</option>' + sedes.map(s => `<option value="${s.id}">${escaparHTML(s.nombre)}</option>`).join('');
    grid.innerHTML = !entrenadorasData.length
      ? '<div class="col-12 text-center text-muted py-4">Aún no hay entrenadoras registradas</div>'
      : entrenadorasData.map(e => `
        <div class="col-sm-6 col-lg-4 col-xl-3">
          <div class="table-container h-100 text-center">
            <div class="rounded-circle bg-light border mx-auto mb-2 overflow-hidden d-flex align-items-center justify-content-center" style="width:96px;height:96px;">
              ${e.foto ? `<img src="${escaparHTML(e.foto)}" style="width:100%;height:100%;object-fit:cover;" alt="">` : '<i class="fas fa-user fa-2x text-muted"></i>'}
            </div>
            <h6 class="fw-bold mb-0">${escaparHTML(e.nombre)}</h6>
            <div class="small" style="color: var(--gf-pink);">${e.genero === 'Masculino' ? 'Entrenador' : 'Entrenadora'} · ${escaparHTML(e.especialidad)}</div>
            <div class="small text-muted mt-1">${escaparHTML(e.sede || 'Sin sede')} · <span class="badge ${e.estado === 'Activo' ? 'bg-success' : 'bg-secondary'}">${escaparHTML(e.estado)}</span></div>
            <p class="small mt-2 mb-2">${escaparHTML(e.descripcion || '')}</p>
            <button class="btn btn-sm btn-outline-primary" data-on-click="abrirEntrenadora" data-args="${accionArgs(e.id)}"><i class="fas fa-edit"></i> Editar</button>
            <button class="btn btn-sm btn-outline-danger" data-on-click="eliminarEntrenadora" data-args="${accionArgs(e.id)}"><i class="fas fa-trash"></i></button>
          </div>
        </div>`).join('');
  } catch (err) {
    grid.innerHTML = `<div class="col-12 text-center text-danger py-4">${escaparHTML(err.message)}</div>`;
  }
}

window.abrirEntrenadora = function (id) {
  const e = entrenadorasData.find(x => x.id === id) || {};
  $id('formEntrenadora').reset();
  fotoActual = undefined;
  $id('tituloEntrenadora').textContent = e.id ? 'Editar entrenadora' : 'Nueva entrenadora';
  $id('ent_id').value = e.id || '';
  $id('ent_nombre').value = e.nombre || '';
  $id('ent_especialidad').value = e.especialidad || '';
  $id('ent_genero').value = e.genero || 'Femenino';
  $id('ent_descripcion').value = e.descripcion || '';
  $id('ent_sede').value = e.sede_id || '';
  $id('ent_orden').value = e.orden ?? (entrenadorasData.length + 1);
  $id('ent_estado').value = e.estado || 'Activo';
  pintarFoto(e.foto);
  bootstrap.Modal.getOrCreateInstance($id('modalEntrenadora')).show();
};

window.eliminarEntrenadora = async function (id) {
  const e = entrenadorasData.find(x => x.id === id);
  const r = await Swal.fire({ icon: 'warning', title: 'Eliminar entrenadora', html: `¿Eliminar a <b>${escaparHTML(e.nombre)}</b>? Dejará de verse en la web.`, showCancelButton: true, confirmButtonColor: '#d33', confirmButtonText: 'Eliminar', cancelButtonText: 'Cancelar' });
  if (!r.isConfirmed) return;
  const res = await fetch(`/api/entrenadoras/${id}`, { method: 'DELETE' });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) return Swal.fire('Error', d.error || 'No se pudo eliminar', 'error');
  showToast('Entrenadora eliminada', 'success');
  cargarEntrenadoras();
};

// Reduce la foto a 700 px antes de enviarla (menos peso en la BD y en la web). Las fotos recortadas
// (PNG/WEBP con fondo transparente) conservan la transparencia: se guardan en WEBP (o PNG si el navegador
// no sabe crear WEBP). Las demás, en JPG.
function reducirFoto(archivo) {
  return new Promise((ok, falla) => {
    if (archivo.size > 8 * 1024 * 1024) return falla(new Error('La imagen es muy pesada (máx. 8 MB).'));
    const transparente = /^image\/(png|webp)$/.test(archivo.type);
    const img = new Image();
    img.onload = () => {
      const lado = 700, escala = Math.min(1, lado / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * escala); c.height = Math.round(img.height * escala);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      if (!transparente) return ok(c.toDataURL('image/jpeg', 0.85));
      const webp = c.toDataURL('image/webp', 0.9);
      ok(webp.startsWith('data:image/webp') ? webp : c.toDataURL('image/png'));
    };
    img.onerror = () => falla(new Error('No se pudo leer la imagen.'));
    img.src = URL.createObjectURL(archivo);
  });
}

document.addEventListener('DOMContentLoaded', () => {
  cargarEntrenadoras();
  $id('ent_foto').addEventListener('change', async (ev) => {
    const archivo = ev.target.files[0];
    if (!archivo) return;
    try { fotoActual = await reducirFoto(archivo); pintarFoto(fotoActual); }
    catch (e) { ev.target.value = ''; Swal.fire('Foto', e.message, 'warning'); }
  });
  $id('ent_quitar_foto').addEventListener('click', () => { fotoActual = null; $id('ent_foto').value = ''; pintarFoto(null); });
  $id('formEntrenadora').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = $id('ent_id').value;
    const datos = {
      nombre: $id('ent_nombre').value, genero: $id('ent_genero').value, especialidad: $id('ent_especialidad').value, descripcion: $id('ent_descripcion').value,
      sede_id: $id('ent_sede').value || null, orden: $id('ent_orden').value, estado: $id('ent_estado').value
    };
    if (fotoActual !== undefined) datos.foto = fotoActual;
    const res = await fetch(id ? `/api/entrenadoras/${id}` : '/api/entrenadoras', { method: id ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return Swal.fire('Revisa los datos', d.error || 'No se pudo guardar', 'warning');
    bootstrap.Modal.getInstance($id('modalEntrenadora')).hide();
    showToast('Entrenadora guardada', 'success');
    cargarEntrenadoras();
  });
});
