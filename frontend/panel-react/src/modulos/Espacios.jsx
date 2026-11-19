// =============================================
// GIRL FIT - Módulo Espacios (zona de pesas, cardio...: se publican en la página web con fotos)
// =============================================
// Diseño del prototipo (sección Página web): lista a la izquierda (subir/bajar y visible en la web), editor debajo y
// vista previa de la galería a la derecha. Misma API de siempre.
//   - Hasta 6 fotos por espacio, la primera es la portada. Cada foto se reduce a 1200 px (JPG).
//   - Al editar sin tocar las fotos no se reenvían (fotosCambiadas), igual que antes.
import { useCallback, useEffect, useRef, useState } from 'react';
import Pagina from '../componentes/Pagina.jsx';
import { Campo, Selector } from '../componentes/Campos.jsx';
import { EditorWeb, Interruptor, ListaWeb, VistaPrevia, reordenar, useEdicionWeb } from '../componentes/SeccionWeb.jsx';
import { api } from '../nucleo/api';
import { advertencia, confirmar, error, escaparHTML, Swal, toast } from '../nucleo/avisos';
import { errorDe } from '../nucleo/validar';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { reducirFoto } from '../nucleo/util';

const MAX_FOTOS = 6;
const VACIO = { id: null, nombre: '', descripcion: '', icono: 'bi-stars', sede_id: '', orden: '0', estado: 'Activo' };
const ICONOS = [
  { valor: 'bi-lightning-charge', texto: 'Fuerza' }, { valor: 'bi-heart-pulse', texto: 'Cardio' }, { valor: 'bi-people', texto: 'Grupal' },
  { valor: 'bi-activity', texto: 'Funcional' }, { valor: 'bi-bicycle', texto: 'Spinning' }, { valor: 'bi-flower1', texto: 'Yoga / relajación' },
  { valor: 'bi-droplet', texto: 'Duchas / vestidores' }, { valor: 'bi-stars', texto: 'Otro' }
];

// Los íconos "bi-..." son de Bootstrap Icons: el panel en React no los carga, así que se agregan aquí (una sola vez).
function useIconosBootstrap() {
  useEffect(() => {
    if (document.getElementById('bootstrap-icons-css')) return;
    const l = document.createElement('link');
    l.id = 'bootstrap-icons-css';
    l.rel = 'stylesheet';
    l.href = 'https://cdnjs.cloudflare.com/ajax/libs/bootstrap-icons/1.11.3/font/bootstrap-icons.min.css';
    document.head.appendChild(l);
  }, []);
}

export default function Espacios({ sesion, ir }) {
  useIconosBootstrap();
  const [lista, setLista] = useState(null); // null = cargando
  const [sedes, setSedes] = useState([]);
  const [falla, setFalla] = useState('');
  const [fotos, setFotos] = useState([]); // fotos del formulario abierto (data:image/... o /img/...)
  const [cambiadas, setCambiadas] = useState(false);
  const [procesando, setProcesando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const archivos = useRef(null);

  const cargar = useCallback(async () => {
    try {
      const [esp, sed] = await Promise.all([api('/api/espacios'), api('/api/sedes').catch(() => [])]);
      setLista(esp);
      setSedes(Array.isArray(sed) ? sed : []); // sin sedes: queda "Todas"
      setFalla('');
    } catch (e) { setFalla(e.message); }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);
  // Los espacios muestran su sede: también se actualizan cuando cambian las sedes
  useTiempoReal(['espacios', 'sedes'], cargar);

  const ed = useEdicionWeb({
    lista,
    otrosCambios: cambiadas,
    aFormulario: (e) => ({ ...VACIO, id: e.id, nombre: e.nombre || '', descripcion: e.descripcion || '', icono: e.icono || 'bi-stars', sede_id: String(e.sede_id || ''), orden: String(e.orden ?? ''), estado: e.estado }),
    vacio: () => ({ ...VACIO, orden: String((lista || []).length + 1) }),
    alAbrir: (e) => { setFotos([...(e ? e.fotos || [] : [])]); setCambiadas(false); }
  });
  const { editando, poner } = ed;

  async function elegirFotos(ev) {
    const elegidas = [...ev.target.files];
    ev.target.value = '';
    const libres = MAX_FOTOS - fotos.length;
    if (elegidas.length > libres) Swal.fire('Fotos', `Se pueden tener hasta ${MAX_FOTOS} fotos: se agregarán ${Math.max(libres, 0)}.`, 'info');
    setProcesando(true);
    try {
      for (const a of elegidas.slice(0, Math.max(libres, 0))) {
        try {
          const f = await reducirFoto(a, { tipos: /^image\/(png|jpeg|webp)$/ });
          setFotos(prev => [...prev, f]);
          setCambiadas(true);
        } catch (e) { advertencia('Foto', e.message); }
      }
    } finally { setProcesando(false); }
  }
  const portada = (i) => { setFotos(prev => [prev[i], ...prev.filter((_, j) => j !== i)]); setCambiadas(true); };
  const quitar = (i) => { setFotos(prev => prev.filter((_, j) => j !== i)); setCambiadas(true); };

  const cuerpoDe = (x, cambios = {}) => ({ nombre: x.nombre, descripcion: x.descripcion || '', icono: x.icono || 'bi-stars', sede_id: x.sede_id || '', orden: x.orden, estado: x.estado, ...cambios });

  async function guardar(ev) {
    ev.preventDefault();
    const { id, nombre, descripcion, icono, sede_id, orden, estado } = editando;
    { const e = errorDe('nombreCosa', nombre, true); if (e) return advertencia('Nombre del espacio', e); }
    const datos = { nombre, descripcion, icono, sede_id, orden, estado };
    if (cambiadas || !id) datos.fotos = fotos; // al editar sin tocar fotos no se reenvían
    setGuardando(true);
    try {
      await api(id ? `/api/espacios/${id}` : '/api/espacios', { metodo: id ? 'PUT' : 'POST', cuerpo: datos });
      ed.guardado(id);
      setCambiadas(false);
      toast('Espacio guardado');
      await cargar();
    } catch (e) { advertencia('Revisa los datos', e.message); }
    setGuardando(false);
  }

  async function eliminar() {
    const e = editando;
    const si = await confirmar({ titulo: 'Eliminar espacio', html: `¿Eliminar <b>${escaparHTML(e.nombre)}</b> y sus fotos? Dejará de verse en la web.`, boton: 'Eliminar', peligro: true });
    if (!si) return;
    try {
      await api(`/api/espacios/${e.id}`, { metodo: 'DELETE' });
      toast('Espacio eliminado');
      ed.setEditando(null);
      cargar();
    } catch (err) { error('Error', err.message); }
  }

  async function mover(id, paso) {
    const r = reordenar(lista, id, paso);
    if (!r) return;
    setOcupado(true);
    setLista(r.nueva);
    try {
      for (const { x, orden } of r.cambian) await api(`/api/espacios/${x.id}`, { metodo: 'PUT', cuerpo: cuerpoDe(x, { orden }) });
      if (editando && editando.id) { const yo = r.nueva.find(x => x.id === editando.id); if (yo) ed.setEditando(f => ({ ...f, orden: String(yo.orden) })); }
    } catch (e) { advertencia('No se pudo cambiar el orden', e.message); }
    setOcupado(false);
    cargar();
  }

  async function cambiarVisible(id, visible) {
    const x = lista.find(e => e.id === id);
    const estado = visible ? 'Activo' : 'Inactivo';
    setOcupado(true);
    try {
      await api(`/api/espacios/${id}`, { metodo: 'PUT', cuerpo: cuerpoDe(x, { estado }) });
      if (editando && editando.id === id) ed.setEditando(f => ({ ...f, estado }));
      toast(visible ? 'Se verá en la web' : 'Oculto: ya no se ve en la web');
    } catch (e) { advertencia('No se pudo cambiar', e.message); }
    setOcupado(false);
    cargar();
  }

  const nombreSede = (id) => { const s = sedes.find(x => String(x.id) === String(id)); return s ? s.nombre : ''; };
  const items = (lista || []).map(e => ({
    id: e.id, titulo: e.nombre, foto: e.fotos && e.fotos[0], icono: `bi ${e.icono || 'bi-stars'}`, visible: e.estado === 'Activo',
    detalle: [e.sede || 'Todas las sedes', e.fotos && e.fotos.length ? `${e.fotos.length} ${e.fotos.length === 1 ? 'foto' : 'fotos'}` : 'sin fotos (se muestra el ícono)'].join(' · ')
  }));
  // En la vista previa: los visibles, con lo que se está escribiendo en el abierto
  const previa = (lista || []).map(e => (editando && e.id === editando.id ? { ...e, ...editando, fotos } : e));
  if (editando && !editando.id) previa.push({ ...editando, id: 'nuevo', fotos });
  const visibles = previa.filter(e => e.estado === 'Activo' || (editando && (e.id === editando.id || e.id === 'nuevo')));

  return (
    <Pagina titulo="Espacios" icono="fa-images" sesion={sesion} ir={ir}>
      <div className="gf-web">
        <div className="gf-web-izq">
          <ListaWeb id="grid-espacios" titulo="Espacios del gimnasio" ayuda="Se muestran como galería en la web"
            items={items} cargando={lista === null} falla={falla} ocupado={ocupado}
            vacio="Aún no hay espacios. Agrega la zona de pesas, cardio u otro ambiente con sus fotos."
            elegido={editando && editando.id} alElegir={ed.elegir} alMover={mover} alVisible={cambiarVisible}
            textoAgregar="Agregar espacio" alAgregar={ed.agregar} />

          {editando ? (
            <EditorWeb id="editor-espacio" titulo={editando.id ? 'Editar espacio' : 'Nuevo espacio'} alGuardar={guardar} alCancelar={ed.cancelar}
              alEliminar={editando.id ? eliminar : null} guardando={guardando} deshabilitado={procesando}>
              <div>
                <span className="fw-bold small d-block">Fotos <span className="text-muted fw-normal">(máximo {MAX_FOTOS} · la primera es la portada · sin fotos se muestra el ícono)</span></span>
                <div className="d-flex flex-wrap gap-2 mt-2">
                  {fotos.map((f, i) => (
                    <div className="gf-web-foto-caja" style={{ width: 120, height: 90 }} key={`${i}-${f.length}-${f.slice(-20)}`}>
                      <img src={f} alt="" />
                      {i === 0 ? <span className="badge position-absolute bottom-0 start-0 m-1" style={{ background: 'var(--gf-pink)' }}>Portada</span>
                        : <button type="button" className="btn btn-light btn-sm position-absolute bottom-0 start-0 m-1 py-0 px-1" title="Usar como portada" onClick={() => portada(i)}><i className="fas fa-star"></i></button>}
                      <button type="button" className="btn btn-danger btn-sm position-absolute top-0 end-0 m-1 py-0 px-1" title="Quitar" onClick={() => quitar(i)}><i className="fas fa-times"></i></button>
                    </div>
                  ))}
                  {fotos.length < MAX_FOTOS ? (
                    <label className="gf-web-foto-caja flex-column gap-1 mb-0" style={{ width: 120, height: 90, cursor: 'pointer', border: '2px dashed #E2D9CF' }}>
                      <i className="fas fa-cloud-upload-alt" style={{ fontSize: 18 }}></i>{procesando ? 'Procesando…' : 'Agregar fotos'}
                      <input type="file" ref={archivos} className="d-none" accept="image/png,image/jpeg,image/webp" multiple onChange={elegirFotos} />
                    </label>
                  ) : null}
                </div>
              </div>
              <Campo etiqueta={<>Nombre<span className="gf-web-cuenta">{editando.nombre.length}/120</span></>} valor={editando.nombre} alCambiar={poner('nombre')} obligatorio maxLength={120} placeholder="Zona de pesas" clase="" />
              <div>
                <label className="form-label" htmlFor="esp_desc">Descripción<span className="gf-web-cuenta">{editando.descripcion.length}/500</span></label>
                <textarea id="esp_desc" className="form-control" rows={2} maxLength={500} placeholder="Máquinas y peso libre para entrenamiento de fuerza." value={editando.descripcion} onChange={(ev) => poner('descripcion')(ev.target.value)}></textarea>
              </div>
              <div className="row g-2">
                <div className="col-md-6"><Selector etiqueta="Sede" valor={editando.sede_id} alCambiar={poner('sede_id')} clase=""
                  opciones={[{ valor: '', texto: 'Todas / sin sede' }, ...sedes.map(s => ({ valor: String(s.id), texto: s.nombre }))]} /></div>
                <div className="col-md-6">
                  <label className="form-label">Ícono (si no hay fotos)</label>
                  <div className="input-group">
                    <span className="input-group-text"><i className={`bi ${editando.icono}`}></i></span>
                    <select className="form-select" value={editando.icono} onChange={(ev) => poner('icono')(ev.target.value)}>
                      {ICONOS.map(o => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
                    </select>
                  </div>
                </div>
              </div>
              {!editando.id ? (
                <label className="d-flex align-items-center gap-2 fw-bold small mb-0">
                  <Interruptor activo={editando.estado === 'Activo'} alCambiar={(v) => poner('estado')(v ? 'Activo' : 'Inactivo')} />Visible en la web al guardar
                </label>
              ) : null}
            </EditorWeb>
          ) : null}
        </div>

        <VistaPrevia>
          {(movil) => (visibles.length ? (
            <div className="gf-web-previa-cuerpo">
              <h4>Nuestros espacios</h4>
              <div className="esp-previa" style={{ gridTemplateColumns: `repeat(${movil ? 1 : 2}, minmax(0, 1fr))` }}>
                {visibles.map(e => (
                  <div key={e.id} className={`esp-previa-item${editando && (e.id === editando.id || e.id === 'nuevo') ? ' gf-web-anillo' : ''}${e.estado === 'Activo' ? '' : ' oculto'}`}>
                    <div className="esp-previa-foto">{e.fotos && e.fotos.length ? <img src={e.fotos[0]} alt="" /> : <i className={`bi ${e.icono || 'bi-stars'}`}></i>}</div>
                    <div className="p-2">
                      <b className="d-block small">{e.nombre || 'Nombre del espacio'}</b>
                      {e.sede_id || e.sede ? <span className="d-block" style={{ fontSize: 10.5, color: '#AD5577', fontWeight: 800 }}>{nombreSede(e.sede_id) || e.sede}</span> : null}
                      <span className="d-block" style={{ fontSize: 10.5, color: '#6B6762', lineHeight: 1.35 }}>{e.descripcion || ''}</span>
                    </div>
                  </div>
                ))}
              </div>
              {editando && editando.estado !== 'Activo' ? <div className="gf-web-aviso-oculto rounded-3">Este espacio está oculto: no se verá en la web</div> : null}
            </div>
          ) : <div className="gf-web-previa-vacia">No hay nada visible en esta sección</div>)}
        </VistaPrevia>
      </div>
    </Pagina>
  );
}
