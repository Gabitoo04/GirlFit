// =============================================
// GIRL FIT - Módulo Entrenadoras (se publican en la página web)
// =============================================
// Misma API y mensajes que el módulo antiguo (frontend/panel/js/entrenadoras.js).
//   - La foto se reduce a 700 px en el navegador; los PNG/WEBP con fondo transparente conservan la transparencia.
//   - foto: undefined = no cambiar; null = quitar; 'data:...' = nueva (igual que antes).
import { useCallback, useEffect, useRef, useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import Pagina from '../componentes/Pagina.jsx';
import { Campo, CampoNumero, Selector } from '../componentes/Campos.jsx';
import { AccionesFila, BotonesGuardar, Estado, EstadoVacio } from '../componentes/Ui.jsx';
import { api } from '../nucleo/api';
import { advertencia, confirmar, error, escaparHTML, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { reducirFoto } from '../nucleo/util';

const VACIA = { id: null, nombre: '', genero: 'Femenino', especialidad: '', descripcion: '', sede_id: '', usuario_id: '', membresias: [], orden: '0', estado: 'Activo', foto: null };

export default function Entrenadoras({ sesion, ir }) {
  const [lista, setLista] = useState(null); // null = cargando
  const [sedes, setSedes] = useState([]);
  const [cuentas, setCuentas] = useState([]); // cuentas del sistema que pueden recibir sus solicitudes
  const [planes, setPlanes] = useState([]); // membresías activas (para elegir quiénes pueden entrenar con ella)
  const [falla, setFalla] = useState('');
  const [editando, setEditando] = useState(null); // formulario abierto (null = cerrado)
  const [foto, setFoto] = useState(undefined); // undefined = no cambiar; null = quitar; 'data:...' = nueva
  const [guardando, setGuardando] = useState(false);
  const archivo = useRef(null);

  const cargar = useCallback(async () => {
    try {
      const [ent, sed, cue, pla] = await Promise.all([api('/api/entrenadoras'), api('/api/sedes').catch(() => []), api('/api/entrenadoras/cuentas').catch(() => []), api('/api/publico/planes').catch(() => [])]);
      setLista(ent);
      setSedes(Array.isArray(sed) ? sed : []);
      setCuentas(Array.isArray(cue) ? cue : []);
      setPlanes(Array.isArray(pla) ? pla : []);
      setFalla('');
    } catch (e) { setFalla(e.message); }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);
  // Las entrenadoras muestran su sede: también se actualizan cuando cambian las sedes
  useTiempoReal(['entrenadoras', 'sedes'], cargar);

  const abrir = (e) => {
    setFoto(undefined);
    setEditando(e
      ? { ...VACIA, ...e, descripcion: e.descripcion || '', sede_id: String(e.sede_id || ''), usuario_id: String(e.usuario_id || ''), membresias: (e.membresias || []).map(m => m.id), orden: String(e.orden ?? (lista || []).length + 1), foto: e.foto || null }
      : { ...VACIA, orden: String((lista || []).length + 1) });
  };
  const poner = (campo) => (valor) => setEditando(f => ({ ...f, [campo]: valor }));

  async function elegirFoto(ev) {
    const f = ev.target.files[0];
    if (!f) return;
    try { setFoto(await reducirFoto(f, { lado: 700, maxMB: 8, calidad: 0.85, transparencia: true })); }
    catch (e) { ev.target.value = ''; advertencia('Foto', e.message); }
  }
  function quitarFoto() {
    setFoto(null);
    if (archivo.current) archivo.current.value = '';
  }

  async function guardar(ev) {
    ev.preventDefault();
    const { id, nombre, genero, especialidad, descripcion, sede_id, usuario_id, membresias, orden, estado } = editando;
    const datos = { nombre, genero, especialidad, descripcion, sede_id: sede_id || null, usuario_id: usuario_id || null, membresias, orden, estado };
    if (foto !== undefined) datos.foto = foto;
    setGuardando(true);
    try {
      await api(id ? `/api/entrenadoras/${id}` : '/api/entrenadoras', { metodo: id ? 'PUT' : 'POST', cuerpo: datos });
      setEditando(null);
      toast('Entrenadora guardada');
      cargar();
    } catch (e) { advertencia('Revisa los datos', e.message); }
    setGuardando(false);
  }

  async function eliminar(e) {
    const si = await confirmar({ titulo: 'Eliminar entrenadora', html: `¿Eliminar a <b>${escaparHTML(e.nombre)}</b>? Dejará de verse en la web. No se borra: queda oculta.`, boton: 'Eliminar', peligro: true });
    if (!si) return;
    try {
      await api(`/api/entrenadoras/${e.id}`, { metodo: 'DELETE' });
      toast('Entrenadora eliminada');
      cargar();
    } catch (err) { error('Error', err.message); }
  }

  const fotoVista = editando ? (foto === undefined ? editando.foto : foto) : null;

  return (
    <Pagina titulo="Entrenadoras" icono="fa-user-tie" sesion={sesion} ir={ir}
      ayuda="Las entrenadoras activas se muestran en la página web (sección Entrenadoras)."
      acciones={<button type="button" className="btn btn-gym fw-bold" onClick={() => abrir(null)}><i className="fas fa-plus me-2"></i>Nueva entrenadora</button>}>

      <div className="row g-3" id="grid-entrenadoras">
        {falla ? <div className="col-12 text-center text-danger py-4">{falla}</div>
          : lista === null ? <div className="col-12 text-center py-4">Cargando...</div>
            : !lista.length ? <div className="col-12"><div className="table-container"><EstadoVacio icono="fa-user-tie" texto="Aún no hay entrenadoras" detalle="Agrégalas para que se vean en la página web." accion={{ texto: 'Agregar la primera entrenadora', icono: 'fa-plus', onClick: () => abrir(null) }} /></div></div>
              : lista.map(e => (
                <div className="col-sm-6 col-lg-4 col-xl-3" key={e.id}>
                  <div className="table-container h-100 text-center">
                    <div className="rounded-circle bg-light border mx-auto mb-2 overflow-hidden d-flex align-items-center justify-content-center" style={{ width: 96, height: 96 }}>
                      {e.foto ? <img src={e.foto} style={{ width: '100%', height: '100%', objectFit: 'cover' }} alt="" /> : <i className="fas fa-user fa-2x text-muted"></i>}
                    </div>
                    <h6 className="fw-bold mb-0">{e.nombre}</h6>
                    <div className="small" style={{ color: 'var(--gf-pink)' }}>{e.genero === 'Masculino' ? 'Entrenador' : 'Entrenadora'} · {e.especialidad}</div>
                    <div className="small text-muted mt-1">{e.sede || 'Sin sede'} · <Estado tipo={e.estado === 'Activo' ? 'ok' : 'neutro'}>{e.estado}</Estado></div>
                    <div className="small mt-1" title="Recibe en la campana y por correo las solicitudes de la web">
                      {e.usuario ? <><i className="fas fa-bell me-1 text-success"></i>Avisos a {e.usuario}</> : <span className="text-muted"><i className="fas fa-bell-slash me-1"></i>Sin cuenta: avisos a recepción</span>}
                    </div>
                    <div className="small mt-1 text-muted">
                      <i className="fas fa-id-card me-1"></i>{e.membresias && e.membresias.length ? `Solo: ${e.membresias.map(m => m.nombre).join(', ')}` : 'Todas las membresías'}
                    </div>
                    <p className="small mt-2 mb-2">{e.descripcion || ''}</p>
                    <div className="d-flex justify-content-center">
                      <AccionesFila
                        acciones={[{ texto: 'Editar', icono: 'fa-edit', onClick: () => abrir(e) }]}
                        menu={[{ texto: 'Eliminar', icono: 'fa-trash', peligro: true, onClick: () => eliminar(e) }]} />
                    </div>
                  </div>
                </div>
              ))}
      </div>

      <Modal show={!!editando} onHide={() => setEditando(null)} centered>
        {editando ? (
          <form onSubmit={guardar}>
            <Modal.Header closeButton><Modal.Title className="fw-bold fs-5">{editando.id ? 'Editar entrenadora' : 'Nueva entrenadora'}</Modal.Title></Modal.Header>
            <Modal.Body>
              <div className="d-flex align-items-center gap-3 mb-3">
                <div className="rounded-circle bg-light border d-flex align-items-center justify-content-center overflow-hidden" style={{ width: 84, height: 84, flexShrink: 0 }}>
                  {fotoVista ? <img src={fotoVista} style={{ width: '100%', height: '100%', objectFit: 'cover' }} alt="" /> : <i className="fas fa-user fa-2x text-muted"></i>}
                </div>
                <div className="flex-grow-1">
                  <label className="form-label mb-1">Foto (opcional)</label>
                  <input type="file" ref={archivo} className="form-control form-control-sm" accept="image/png,image/jpeg,image/webp" onChange={elegirFoto} />
                  <small className="text-muted d-block mt-1">Consejo: sube la foto <b>sin fondo</b> (PNG) y en la web se verá recortada. En Windows 11: app Fotos → Editar → Quitar fondo.</small>
                  <button type="button" className="btn btn-link btn-sm p-0 text-danger" onClick={quitarFoto}>Quitar foto</button>
                </div>
              </div>
              <div className="row g-2">
                <div className="col-8"><Campo etiqueta="Nombre" valor={editando.nombre} alCambiar={poner('nombre')} validar="nombre" obligatorio /></div>
                <div className="col-4"><Selector etiqueta="Género" valor={editando.genero} alCambiar={poner('genero')} opciones={['Femenino', 'Masculino']} /></div>
              </div>
              <Campo etiqueta="Especialidad" valor={editando.especialidad} alCambiar={poner('especialidad')} obligatorio maxLength={120} placeholder="Fuerza, funcional, baile..." />
              <label className="form-label">Descripción</label>
              <textarea className="form-control mb-2" rows={2} maxLength={500} value={editando.descripcion} onChange={(ev) => poner('descripcion')(ev.target.value)}></textarea>
              <div className="row g-2">
                <div className="col-6"><Selector etiqueta="Sede" valor={editando.sede_id} alCambiar={poner('sede_id')} clase=""
                  opciones={[{ valor: '', texto: 'Sin sede' }, ...sedes.map(s => ({ valor: String(s.id), texto: s.nombre }))]} /></div>
                <div className="col-3"><CampoNumero etiqueta="Orden" valor={editando.orden} alCambiar={poner('orden')} min={0} max={999} clase="" /></div>
                <div className="col-3"><Selector etiqueta="Estado" valor={editando.estado} alCambiar={poner('estado')} opciones={['Activo', 'Inactivo']} clase="" /></div>
              </div>
              <div className="mt-2">
                <Selector etiqueta="Cuenta que recibe sus solicitudes" valor={editando.usuario_id} alCambiar={poner('usuario_id')} clase=""
                  opciones={[{ valor: '', texto: 'Ninguna (avisar a recepción)' }, ...cuentas.map(u => ({ valor: String(u.id), texto: `${u.nombre} · ${u.perfil}` }))]} />
                <small className="text-muted">Cuando una clienta la elija en la web, le llegará un aviso en la campana y un correo.</small>
              </div>
              <div className="mt-3">
                <label className="form-label mb-1">¿Qué membresías pueden elegirla en la web?</label>
                <div className="d-flex flex-wrap gap-2">
                  {planes.map(p => {
                    const marcada = editando.membresias.includes(p.id);
                    return (
                      <button type="button" key={p.id} className={`filtro-chip${marcada ? ' activo' : ''}`} aria-pressed={marcada}
                        onClick={() => poner('membresias')(marcada ? editando.membresias.filter(x => x !== p.id) : [...editando.membresias, p.id])}>
                        {marcada ? <i className="fas fa-check me-1"></i> : null}{p.nombre}
                      </button>
                    );
                  })}
                </div>
                <small className="text-muted">{editando.membresias.length ? 'Solo las marcadas podrán enviarle solicitudes.' : 'Sin marcar ninguna: la puede elegir cualquier membresía.'}</small>
              </div>
            </Modal.Body>
            <Modal.Footer>
              <BotonesGuardar alCancelar={() => setEditando(null)} guardando={guardando} />
            </Modal.Footer>
          </form>
        ) : null}
      </Modal>
    </Pagina>
  );
}
