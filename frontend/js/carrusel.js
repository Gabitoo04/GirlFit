// =============================================
// GIRL FIT - Carrusel del inicio de la página web (diapositivas + ofertas automáticas)
// =============================================
let diapositivas = [];
let fotoActual = undefined; // undefined = no cambiar; null = quitar; 'data:...' = nueva
const $id = (id) => document.getElementById(id);
const DESTINOS = { membresias: 'Membresías', tienda: 'Tienda', espacios: 'Espacios', entrenadoras: 'Entrenadoras', locales: 'Locales' };
const fecha = (f) => (f ? f.split('-').reverse().join('/') : '');
const hoy = () => new Date().toLocaleDateString('en-CA'); // AAAA-MM-DD local

// Estado según las fechas: lo que la web mostraría hoy
function vigencia(d) {
  if (d.estado !== 'Activo') return ['Inactiva', 'bg-secondary'];
  if (d.desde && d.desde > hoy()) return [`Desde el ${fecha(d.desde)}`, 'bg-info text-dark'];
  if (d.hasta && d.hasta < hoy()) return ['Vencida', 'bg-warning text-dark'];
  return ['En la web', 'bg-success'];
}

// La vista previa se arma con textContent / style (sin innerHTML de datos)
function pintarDiapo(el, d) {
  el.style.backgroundImage = d.foto ? `url("${d.foto}")` : '';
  el.style.backgroundPosition = d.encuadre || '50% 50%';
  // Imagen completa: se dibuja entera sobre la misma imagen desenfocada (igual que en la web)
  if (!el.querySelector('.diapo-img')) el.insertAdjacentHTML('afterbegin', '<div class="diapo-img"></div>');
  const completa = !!d.foto && d.ajuste === 'Completa';
  el.classList.toggle('completa', completa);
  if (completa) el.style.setProperty('--foto', `url("${d.foto}")`); else el.style.removeProperty('--foto');
  el.classList.toggle('sin-texto', !!d.foto && !d.titulo); // banner: sin título ni sombra encima
  el.querySelector('h5').textContent = d.titulo || 'Título de la diapositiva';
  el.querySelector('p').textContent = d.texto || '';
  const b = el.querySelector('.diapo-boton');
  b.textContent = d.boton_texto || '';
  b.style.display = d.boton_texto ? '' : 'none';
}

async function cargarCarrusel() {
  const grid = $id('grid-carrusel');
  try {
    const res = await fetch('/api/carrusel');
    const datos = await res.json();
    if (!res.ok) throw new Error(datos.error || 'No se pudo cargar el carrusel');
    diapositivas = datos.diapositivas;
    $id('ofertasAuto').checked = datos.ofertas_automaticas;
    if (!diapositivas.length) { grid.innerHTML = '<div class="col-12 text-center text-muted py-4">Aún no hay diapositivas. En la web se mostrarán las fotos de Espacios (y las ofertas, si está activado).</div>'; return; }
    grid.innerHTML = diapositivas.map(d => {
      const [estado, color] = vigencia(d);
      return `
        <div class="col-sm-6 col-lg-4 col-xl-3">
          <div class="table-container h-100 p-2 d-flex flex-column">
            <div class="diapo" data-diapo="${d.id}"><span class="badge ${color}">${escaparHTML(estado)}</span><div class="diapo-texto"><h5></h5><p></p><span class="diapo-boton"></span></div></div>
            <div class="px-1 pt-2 small text-muted flex-grow-1">
              ${d.boton_destino ? `<div><i class="fas fa-link me-1"></i>Botón a ${escaparHTML(DESTINOS[d.boton_destino])}</div>` : ''}
              ${d.desde || d.hasta ? `<div><i class="far fa-calendar me-1"></i>${d.desde ? 'Del ' + fecha(d.desde) : ''} ${d.hasta ? 'al ' + fecha(d.hasta) : ''}</div>` : ''}
              <div>Orden ${d.orden}</div>
            </div>
            <div class="px-1 pt-2">
              <button class="btn btn-sm btn-outline-primary" data-on-click="abrirDiapositiva" data-args="${accionArgs(d.id)}"><i class="fas fa-edit"></i> Editar</button>
              <button class="btn btn-sm btn-outline-danger" data-on-click="eliminarDiapositiva" data-args="${accionArgs(d.id)}"><i class="fas fa-trash"></i></button>
            </div>
          </div>
        </div>`;
    }).join('');
    grid.querySelectorAll('[data-diapo]').forEach(el => pintarDiapo(el, diapositivas.find(x => x.id === Number(el.dataset.diapo))));
  } catch (err) {
    grid.innerHTML = `<div class="col-12 text-center text-danger py-4">${escaparHTML(err.message)}</div>`;
  }
}

// ---------- Encuadre: arrastrar la foto en la vista previa ----------
// La foto llena el recuadro (4:3) y se recorta lo que sobra; el encuadre ("X% Y%") dice qué parte queda a la
// vista, igual que en la web (object-position). Para que la foto siga al mouse se calcula cuánto sobra.
let encuadre = { x: 50, y: 50 };
let proporcionFoto = null; // ancho / alto de la foto actual
const textoEncuadre = () => `${Math.round(encuadre.x)}% ${Math.round(encuadre.y)}%`;
function fotoDelFormulario() {
  const d = diapositivas.find(x => x.id === Number($id('car_id').value)) || {};
  return fotoActual === undefined ? d.foto : fotoActual;
}
function medirFoto(src) {
  proporcionFoto = null;
  if (!src) return;
  const img = new Image();
  img.onload = () => { proporcionFoto = img.width / img.height; };
  img.src = src;
}
function leerEncuadre(texto) {
  const m = String(texto || '').match(/^(\d+)% (\d+)%$/);
  encuadre = m ? { x: Number(m[1]), y: Number(m[2]) } : { x: 50, y: 50 };
}
function activarArrastre() {
  const vista = $id('car_vista');
  let inicio = null;
  vista.addEventListener('pointerdown', (e) => {
    if (!fotoDelFormulario() || !proporcionFoto || $id('car_completa').checked) return; // completa: no se recorta
    inicio = { px: e.clientX, py: e.clientY, x: encuadre.x, y: encuadre.y };
    vista.setPointerCapture(e.pointerId);
    vista.classList.add('arrastrando');
  });
  vista.addEventListener('pointermove', (e) => {
    if (!inicio) return;
    const caja = vista.getBoundingClientRect();
    // Tamaño de la foto dentro del recuadro (cubriéndolo) y cuánto sobra en cada eje
    const escala = Math.max(caja.width / (caja.height * proporcionFoto), 1);
    const anchoFoto = caja.height * proporcionFoto * escala, altoFoto = caja.height * escala;
    const sobraX = anchoFoto - caja.width, sobraY = altoFoto - caja.height;
    const limitar = (v) => Math.min(100, Math.max(0, v));
    if (sobraX > 1) encuadre.x = limitar(inicio.x - (e.clientX - inicio.px) / sobraX * 100);
    if (sobraY > 1) encuadre.y = limitar(inicio.y - (e.clientY - inicio.py) / sobraY * 100);
    vista.style.backgroundPosition = textoEncuadre();
  });
  const soltar = () => { inicio = null; vista.classList.remove('arrastrando'); };
  vista.addEventListener('pointerup', soltar);
  vista.addEventListener('pointercancel', soltar);
}

function vistaPrevia() {
  const completa = $id('car_completa').checked; // entera: no hay nada que encuadrar
  $id('car_centrar').classList.toggle('d-none', completa);
  $id('car_ayuda_encuadre').classList.toggle('d-none', completa);
  pintarDiapo($id('car_vista'), {
    foto: fotoDelFormulario(), encuadre: textoEncuadre(), ajuste: $id('car_completa').checked ? 'Completa' : 'Recortar',
    titulo: $id('car_titulo').value, texto: $id('car_texto').value, boton_texto: $id('car_boton_texto').value
  });
}

window.abrirDiapositiva = function (id) {
  const d = diapositivas.find(x => x.id === id) || {};
  $id('formDiapositiva').reset();
  fotoActual = undefined;
  $id('tituloDiapositiva').textContent = d.id ? 'Editar diapositiva' : 'Nueva diapositiva';
  $id('car_id').value = d.id || '';
  $id('car_titulo').value = d.titulo || '';
  $id('car_texto').value = d.texto || '';
  $id('car_boton_texto').value = d.boton_texto || '';
  $id('car_boton_destino').value = d.boton_destino || '';
  $id('car_desde').value = d.desde || '';
  $id('car_hasta').value = d.hasta || '';
  $id('car_orden').value = d.orden ?? (diapositivas.length + 1);
  $id('car_estado').value = d.estado || 'Activo';
  $id('car_completa').checked = d.ajuste === 'Completa';
  leerEncuadre(d.encuadre);
  medirFoto(d.foto);
  vistaPrevia();
  bootstrap.Modal.getOrCreateInstance($id('modalDiapositiva')).show();
};

window.eliminarDiapositiva = async function (id) {
  const d = diapositivas.find(x => x.id === id);
  const r = await Swal.fire({ icon: 'warning', title: 'Eliminar diapositiva', html: `¿Eliminar <b>${escaparHTML(d.titulo)}</b>? Dejará de verse en la web.`, showCancelButton: true, confirmButtonColor: '#d33', confirmButtonText: 'Eliminar', cancelButtonText: 'Cancelar' });
  if (!r.isConfirmed) return;
  const res = await fetch(`/api/carrusel/${id}`, { method: 'DELETE' });
  const datos = await res.json().catch(() => ({}));
  if (!res.ok) return Swal.fire('Error', datos.error || 'No se pudo eliminar', 'error');
  showToast('Diapositiva eliminada', 'success');
  cargarCarrusel();
};

window.cambiarOfertasAutomaticas = async function () {
  const activo = $id('ofertasAuto').checked;
  const res = await fetch('/api/carrusel/ofertas', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ activo }) });
  if (!res.ok) { $id('ofertasAuto').checked = !activo; return showToast('No se pudo guardar', 'error'); }
  showToast(activo ? 'Las ofertas vigentes se mostrarán en el carrusel' : 'Las ofertas ya no se agregan solas', 'success');
};

// Foto de fondo reducida a 1600 px (JPG): nítida en pantallas grandes y liviana
function reducirFoto(archivo) {
  return new Promise((ok, falla) => {
    // Cualquier imagen que el navegador sepa abrir (JPG, PNG, WEBP, AVIF, GIF...): se convierte a JPG
    if (!/^image\//.test(archivo.type)) return falla(new Error('El archivo no es una imagen.'));
    if (archivo.size > 15 * 1024 * 1024) return falla(new Error('La imagen es muy pesada (máx. 15 MB).'));
    const img = new Image();
    img.onload = () => {
      const lado = 1600, escala = Math.min(1, lado / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * escala); c.height = Math.round(img.height * escala);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      ok(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => falla(new Error('No se pudo abrir la imagen (si es una foto HEIC del iPhone, compártela como JPG).'));
    img.src = URL.createObjectURL(archivo);
  });
}

document.addEventListener('DOMContentLoaded', () => {
  cargarCarrusel();
  ['car_titulo', 'car_texto', 'car_boton_texto'].forEach(id => $id(id).addEventListener('input', vistaPrevia));
  $id('car_foto').addEventListener('change', async (ev) => {
    const archivo = ev.target.files[0];
    if (!archivo) return;
    $id('car_guardar').disabled = true; // no se guarda sin la foto mientras se procesa
    try {
      fotoActual = await reducirFoto(archivo);
      // Foto nueva: centrada; si es vertical, un poco hacia arriba (donde suele estar la cara)
      const img = new Image();
      await new Promise((ok) => { img.onload = ok; img.onerror = ok; img.src = fotoActual; });
      proporcionFoto = img.width / img.height;
      encuadre = { x: 50, y: proporcionFoto < 1 ? 22 : 50 };
      // Muy distinta del recuadro 4:3 (vertical o muy alargada): se recortaría mucho, mejor mostrarla completa
      if (proporcionFoto < 1.1 || proporcionFoto > 1.65) $id('car_completa').checked = true;
      vistaPrevia();
    }
    catch (e) { ev.target.value = ''; Swal.fire('Foto', e.message, 'warning'); }
    finally { $id('car_guardar').disabled = false; }
  });
  $id('car_quitar_foto').addEventListener('click', () => { fotoActual = null; proporcionFoto = null; $id('car_foto').value = ''; vistaPrevia(); });
  $id('car_centrar').addEventListener('click', () => { encuadre = { x: 50, y: 50 }; vistaPrevia(); });
  $id('car_completa').addEventListener('change', vistaPrevia);
  activarArrastre();
  $id('formDiapositiva').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = $id('car_id').value;
    const datos = {
      titulo: $id('car_titulo').value, texto: $id('car_texto').value,
      boton_texto: $id('car_boton_texto').value, boton_destino: $id('car_boton_destino').value,
      desde: $id('car_desde').value, hasta: $id('car_hasta').value,
      orden: $id('car_orden').value, estado: $id('car_estado').value,
      encuadre: textoEncuadre(), ajuste: $id('car_completa').checked ? 'Completa' : 'Recortar'
    };
    if (fotoActual !== undefined) datos.foto = fotoActual;
    $id('car_guardar').disabled = true;
    try {
      const res = await fetch(id ? `/api/carrusel/${id}` : '/api/carrusel', { method: id ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) });
      const r = await res.json().catch(() => ({}));
      if (!res.ok) return Swal.fire('Revisa los datos', r.error || 'No se pudo guardar', 'warning');
      bootstrap.Modal.getInstance($id('modalDiapositiva')).hide();
      showToast('Diapositiva guardada', 'success');
      cargarCarrusel();
    } finally {
      $id('car_guardar').disabled = false;
    }
  });
});
