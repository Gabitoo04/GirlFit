// =============================================
// GIRL FIT - Módulo Entrenadoras (se publican en la página web)
// =============================================
// Misma API y mensajes que el módulo antiguo (frontend/panel/js/entrenadoras.js).
//   - Al elegir la foto se recorta en el navegador con la forma de la web (4:5): arrastrar, acercar y centrar.
//     Los PNG/WEBP con fondo transparente conservan la transparencia.
//   - foto: undefined = no cambiar; null = quitar; 'data:...' = nueva (igual que antes).
import { useCallback, useEffect, useRef, useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import Pagina from '../componentes/Pagina.jsx';
import Recortador from '../componentes/Recortador.jsx';
import { Campo, CampoNumero, Selector } from '../componentes/Campos.jsx';
import { AccionesFila, BotonesGuardar, Estado, EstadoVacio } from '../componentes/Ui.jsx';
import { api } from '../nucleo/api';
import { advertencia, confirmar, error, escaparHTML, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { reducirFoto } from '../nucleo/util';

const VACIA = { id: null, nombre: '', genero: 'Femenino', especialidad: '', descripcion: '', sede_id: '', orden: '0', estado: 'Activo', foto: null };

export default function Entrenadoras({ sesion, ir }) {
  const [lista, setLista] = useState(null); // null = cargando
  const [sedes, setSedes] = useState([]);
  const [falla, setFalla] = useState('');
  const [editando, setEditando] = useState(null); // formulario abierto (null = cerrado)
  const [foto, setFoto] = useState(undefined); // undefined = no cambiar; null = quitar; 'data:...' = nueva
  const [guardando, setGuardando] = useState(false);
  const [porRecortar, setPorRecortar] = useState(null); // foto elegida, esperando que se elija qué parte subir
  const archivo = useRef(null);

  const cargar = useCallback(async () => {
    try {
      const [ent, sed] = await Promise.all([api('/api/entrenadoras'), api('/api/sedes').catch(() => [])]);
      setLista(ent);
      setSedes(Array.isArray(sed) ? sed : []);
      setFalla('');
    } catch (e) { setFalla(e.message); }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);
  // Las entrenadoras muestran su sede: también se actualizan cuando cambian las sedes
  useTiempoReal(['entrenadoras', 'sedes'], cargar);

  const abrir = (e) => {
    setFoto(undefined);
    setEditando(e
      ? { ...VACIA, ...e, descripcion: e.descripcion || '', sede_id: String(e.sede_id || ''), orden: String(e.orden ?? (lista || []).length + 1), foto: e.foto || null }
      : { ...VACIA, orden: String((lista || []).length + 1) });
  };
  const poner = (campo) => (valor) => setEditando(f => ({ ...f, [campo]: valor }));

  async function elegirFoto(ev) {
    const f = ev.target.files[0];
    if (!f) return;
    try { setPorRecortar(await reducirFoto(f, { lado: 1600, maxMB: 15, calidad: 0.9, transparencia: true })); }
    catch (e) { advertencia('Foto', e.message); }
    ev.target.value = ''; // permite volver a elegir la misma foto
  }
  function quitarFoto() {
    setFoto(null);
    if (archivo.current) archivo.current.value = '';
  }

  async function guardar(ev) {
    ev.preventDefault();
    const { id, nombre, genero, especialidad, descripcion, sede_id, orden, estado } = editando;
    const datos = { nombre, genero, especialidad, descripcion, sede_id: sede_id || null, orden, estado };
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
                    <div className="border mx-auto mb-2 overflow-hidden d-flex align-items-center justify-content-center" style={{ width: 96, height: 120, borderRadius: 14, background: '#FCE4EE' }}>
                      {e.foto ? <img src={e.foto} style={{ width: '100%', height: '100%', objectFit: 'cover' }} alt="" /> : <i className="fas fa-user fa-2x text-muted"></i>}
                    </div>
                    <h6 className="fw-bold mb-0">{e.nombre}</h6>
                    <div className="small" style={{ color: 'var(--gf-pink)' }}>{e.genero === 'Masculino' ? 'Entrenador' : 'Entrenadora'} · {e.especialidad}</div>
                    <div className="small text-muted mt-1">{e.sede || 'Sin sede'} · <Estado tipo={e.estado === 'Activo' ? 'ok' : 'neutro'}>{e.estado}</Estado></div>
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
                <div className="border d-flex align-items-center justify-content-center overflow-hidden" style={{ width: 84, height: 105, flexShrink: 0, borderRadius: 14, background: '#FCE4EE' }}>
                  {fotoVista ? <img src={fotoVista} style={{ width: '100%', height: '100%', objectFit: 'cover' }} alt="" /> : <i className="fas fa-user fa-2x text-muted"></i>}
                </div>
                <div className="flex-grow-1">
                  <label className="form-label mb-1">Foto (opcional)</label>
                  <input type="file" ref={archivo} className="form-control form-control-sm" accept="image/png,image/jpeg,image/webp" onChange={elegirFoto} />
                  <small className="text-muted d-block mt-1">Al elegirla podrás encuadrarla (que se vea bien la cara). Si la subes <b>sin fondo</b> (PNG), en la web va sobre un fondo rosado. En Windows 11: app Fotos → Editar → Quitar fondo.</small>
                  {fotoVista ? <button type="button" className="btn btn-link btn-sm p-0 me-3" onClick={() => setPorRecortar(fotoVista)}><i className="fas fa-crop-alt me-1"></i>Ajustar encuadre</button> : null}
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
            </Modal.Body>
            <Modal.Footer>
              <BotonesGuardar alCancelar={() => setEditando(null)} guardando={guardando} />
            </Modal.Footer>
          </form>
        ) : null}
      </Modal>

      <Recortador foto={porRecortar} proporcion={4 / 5} ancho={800} titulo="Encuadra la foto de la entrenadora"
        alCancelar={() => setPorRecortar(null)} alListo={(recorte) => { setFoto(recorte); setPorRecortar(null); }} />
    </Pagina>
  );
}
