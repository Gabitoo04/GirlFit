// =============================================
// GIRL FIT - Módulo Espacios (zona de pesas, cardio...: se publican en la página web con fotos)
// =============================================
// Misma API y mensajes que el módulo antiguo (frontend/panel/js/espacios.js).
//   - Hasta 6 fotos por espacio, la primera es la portada. Cada foto se reduce a 1200 px (JPG).
//   - Al editar sin tocar las fotos no se reenvían (fotosCambiadas), igual que antes.
import { useCallback, useEffect, useRef, useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import Pagina from '../componentes/Pagina.jsx';
import { Campo, CampoNumero, Selector } from '../componentes/Campos.jsx';
import { api } from '../nucleo/api';
import { advertencia, confirmar, error, escaparHTML, Swal, toast } from '../nucleo/avisos';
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
  const [editando, setEditando] = useState(null);
  const [fotos, setFotos] = useState([]); // fotos del formulario abierto (data:image/... o /img/...)
  const [cambiadas, setCambiadas] = useState(false);
  const [procesando, setProcesando] = useState(false);
  const [guardando, setGuardando] = useState(false);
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

  const abrir = (e) => {
    setFotos([...(e ? e.fotos || [] : [])]);
    setCambiadas(false);
    setEditando(e
      ? { ...VACIO, ...e, descripcion: e.descripcion || '', icono: e.icono || 'bi-stars', sede_id: String(e.sede_id || ''), orden: String(e.orden ?? (lista || []).length + 1) }
      : { ...VACIO, orden: String((lista || []).length + 1) });
  };
  const poner = (campo) => (valor) => setEditando(f => ({ ...f, [campo]: valor }));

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

  async function guardar(ev) {
    ev.preventDefault();
    const { id, nombre, descripcion, icono, sede_id, orden, estado } = editando;
    const datos = { nombre, descripcion, icono, sede_id, orden, estado };
    if (cambiadas || !id) datos.fotos = fotos; // al editar sin tocar fotos no se reenvían
    setGuardando(true);
    try {
      await api(id ? `/api/espacios/${id}` : '/api/espacios', { metodo: id ? 'PUT' : 'POST', cuerpo: datos });
      setEditando(null);
      toast('Espacio guardado');
      cargar();
    } catch (e) { advertencia('Revisa los datos', e.message); }
    setGuardando(false);
  }

  async function eliminar(e) {
    const si = await confirmar({ titulo: 'Eliminar espacio', html: `¿Eliminar <b>${escaparHTML(e.nombre)}</b> y sus fotos? Dejará de verse en la web.`, boton: 'Eliminar', peligro: true });
    if (!si) return;
    try {
      await api(`/api/espacios/${e.id}`, { metodo: 'DELETE' });
      toast('Espacio eliminado');
      cargar();
    } catch (err) { error('Error', err.message); }
  }

  return (
    <Pagina titulo="Espacios" icono="fa-images" sesion={sesion} ir={ir}>
      <div className="table-container mb-3 d-flex flex-wrap gap-2 align-items-center justify-content-between">
        <small className="text-muted">Los espacios activos se muestran en la página web (sección Espacios), con sus fotos. La primera foto es la portada.</small>
        <button type="button" className="btn btn-gym fw-bold" onClick={() => abrir(null)}><i className="fas fa-plus me-2"></i>Nuevo espacio</button>
      </div>

      <div className="row g-3" id="grid-espacios">
        {falla ? <div className="col-12 text-center text-danger py-4">{falla}</div>
          : lista === null ? <div className="col-12 text-center py-4">Cargando...</div>
            : !lista.length ? <div className="col-12 text-center text-muted py-4">Aún no hay espacios registrados</div>
              : lista.map(e => (
                <div className="col-sm-6 col-lg-4 col-xl-3" key={e.id}>
                  <div className="table-container h-100 p-0 overflow-hidden d-flex flex-column">
                    <div className="position-relative bg-light d-flex align-items-center justify-content-center" style={{ height: 150 }}>
                      {e.fotos.length
                        ? <img src={e.fotos[0]} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        : <i className={`bi ${e.icono}`} style={{ fontSize: '3rem', color: 'var(--gf-pink)' }}></i>}
                      <span className="badge bg-dark position-absolute top-0 end-0 m-2"><i className="fas fa-camera me-1"></i>{e.fotos.length}</span>
                    </div>
                    <div className="p-3 d-flex flex-column flex-grow-1">
                      <h6 className="fw-bold mb-1">{e.nombre} <span className={`badge ${e.estado === 'Activo' ? 'bg-success' : 'bg-secondary'} align-middle`}>{e.estado}</span></h6>
                      {e.sede ? <div className="small mb-1" style={{ color: 'var(--gf-pink)' }}><i className="fas fa-map-marker-alt me-1"></i>{e.sede}</div> : null}
                      <p className="small text-muted mb-2 flex-grow-1">{e.descripcion || ''}</p>
                      <div>
                        <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => abrir(e)}><i className="fas fa-edit"></i> Editar</button>{' '}
                        <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => eliminar(e)}><i className="fas fa-trash"></i></button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
      </div>

      <Modal show={!!editando} onHide={() => setEditando(null)} centered size="lg">
        {editando ? (
          <form onSubmit={guardar}>
            <Modal.Header closeButton><Modal.Title className="fw-bold fs-5">{editando.id ? 'Editar espacio' : 'Nuevo espacio'}</Modal.Title></Modal.Header>
            <Modal.Body>
              <div className="row g-2">
                <div className="col-md-8"><Campo etiqueta="Nombre" valor={editando.nombre} alCambiar={poner('nombre')} obligatorio maxLength={120} placeholder="Zona de pesas" clase="" /></div>
                <div className="col-md-4">
                  <label className="form-label">Ícono (si no hay fotos)</label>
                  <div className="input-group">
                    <span className="input-group-text"><i className={`bi ${editando.icono}`}></i></span>
                    <select className="form-select" value={editando.icono} onChange={(ev) => poner('icono')(ev.target.value)}>
                      {ICONOS.map(o => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
                    </select>
                  </div>
                </div>
              </div>
              <label className="form-label mt-2">Descripción</label>
              <textarea className="form-control mb-2" rows={2} maxLength={500} placeholder="Máquinas y peso libre para entrenamiento de fuerza." value={editando.descripcion} onChange={(ev) => poner('descripcion')(ev.target.value)}></textarea>
              <div className="row g-2 mb-3">
                <div className="col-12 col-md-6"><Selector etiqueta="Sede" valor={editando.sede_id} alCambiar={poner('sede_id')} clase=""
                  opciones={[{ valor: '', texto: 'Todas / sin sede' }, ...sedes.map(s => ({ valor: String(s.id), texto: s.nombre }))]} /></div>
                <div className="col-6 col-md-3"><CampoNumero etiqueta="Orden" valor={editando.orden} alCambiar={poner('orden')} min={0} max={999} clase="" /></div>
                <div className="col-6 col-md-3"><Selector etiqueta="Estado" valor={editando.estado} alCambiar={poner('estado')} opciones={['Activo', 'Inactivo']} clase="" /></div>
              </div>

              <label className="form-label fw-bold mb-1">Fotos <small className="text-muted fw-normal">(máximo 6 · la primera es la portada)</small></label>
              <input type="file" ref={archivos} className="form-control form-control-sm mb-2" accept="image/png,image/jpeg,image/webp" multiple onChange={elegirFotos} />
              <div className="d-flex flex-wrap gap-2">
                {!fotos.length ? <div className="text-muted small">Sin fotos: en la web se mostrará el ícono.</div>
                  : fotos.map((f, i) => (
                    <div className="position-relative border rounded overflow-hidden" style={{ width: 120, height: 90 }} key={`${i}-${f.length}-${f.slice(-20)}`}>
                      <img src={f} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      {i === 0 ? <span className="badge position-absolute bottom-0 start-0 m-1" style={{ background: 'var(--gf-pink)' }}>Portada</span>
                        : <button type="button" className="btn btn-light btn-sm position-absolute bottom-0 start-0 m-1 py-0 px-1" title="Usar como portada" onClick={() => portada(i)}><i className="fas fa-star"></i></button>}
                      <button type="button" className="btn btn-danger btn-sm position-absolute top-0 end-0 m-1 py-0 px-1" title="Quitar" onClick={() => quitar(i)}><i className="fas fa-times"></i></button>
                    </div>
                  ))}
              </div>
            </Modal.Body>
            <Modal.Footer>
              <button type="button" className="btn btn-secondary" onClick={() => setEditando(null)}>Cancelar</button>
              <button type="submit" className="btn btn-gym fw-bold" disabled={guardando || procesando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
            </Modal.Footer>
          </form>
        ) : null}
      </Modal>
    </Pagina>
  );
}
