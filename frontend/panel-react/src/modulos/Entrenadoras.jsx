// =============================================
// GIRL FIT - Módulo Entrenadoras (se publican en la página web)
// =============================================
// Diseño del prototipo (sección Página web): lista a la izquierda (subir/bajar y visible en la web), editor debajo y
// vista previa del equipo a la derecha. Misma API de siempre.
//   - Al elegir la foto se recorta en el navegador con la forma de la web (4:5): arrastrar, acercar y centrar.
//     Los PNG/WEBP con fondo transparente conservan la transparencia.
//   - foto: undefined = no cambiar; null = quitar; 'data:...' = nueva (igual que antes).
import { useCallback, useEffect, useRef, useState } from 'react';
import Pagina from '../componentes/Pagina.jsx';
import Recortador from '../componentes/Recortador.jsx';
import { Campo, Selector } from '../componentes/Campos.jsx';
import { EditorWeb, Interruptor, ListaWeb, VistaPrevia, reordenar, useEdicionWeb } from '../componentes/SeccionWeb.jsx';
import { api } from '../nucleo/api';
import { advertencia, confirmar, error, escaparHTML, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { reducirFoto } from '../nucleo/util';

const VACIA = { id: null, nombre: '', genero: 'Femenino', especialidad: '', descripcion: '', sede_id: '', orden: '0', estado: 'Activo', foto: null };

export default function Entrenadoras({ sesion, ir }) {
  const [lista, setLista] = useState(null); // null = cargando
  const [sedes, setSedes] = useState([]);
  const [falla, setFalla] = useState('');
  const [foto, setFoto] = useState(undefined); // undefined = no cambiar; null = quitar; 'data:...' = nueva
  const [guardando, setGuardando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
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

  const ed = useEdicionWeb({
    lista,
    otrosCambios: foto !== undefined,
    aFormulario: (e) => ({ ...VACIA, id: e.id, nombre: e.nombre || '', genero: e.genero || 'Femenino', especialidad: e.especialidad || '', descripcion: e.descripcion || '', sede_id: String(e.sede_id || ''), orden: String(e.orden ?? ''), estado: e.estado, foto: e.foto || null }),
    vacio: () => ({ ...VACIA, orden: String((lista || []).length + 1) }),
    alAbrir: () => { setFoto(undefined); if (archivo.current) archivo.current.value = ''; }
  });
  const { editando, poner } = ed;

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

  const cuerpoDe = (x, cambios = {}) => ({ nombre: x.nombre, genero: x.genero, especialidad: x.especialidad, descripcion: x.descripcion || '', sede_id: x.sede_id || null, orden: x.orden, estado: x.estado, ...cambios });

  async function guardar(ev) {
    ev.preventDefault();
    const { id, nombre, genero, especialidad, descripcion, sede_id, orden, estado } = editando;
    const datos = { nombre, genero, especialidad, descripcion, sede_id: sede_id || null, orden, estado };
    if (foto !== undefined) datos.foto = foto;
    setGuardando(true);
    try {
      await api(id ? `/api/entrenadoras/${id}` : '/api/entrenadoras', { metodo: id ? 'PUT' : 'POST', cuerpo: datos });
      ed.guardado(id);
      setFoto(undefined);
      toast('Guardado');
      await cargar();
    } catch (e) { advertencia('Revisa los datos', e.message); }
    setGuardando(false);
  }

  async function eliminar() {
    const e = editando;
    const si = await confirmar({ titulo: 'Eliminar del equipo', html: `¿Eliminar a <b>${escaparHTML(e.nombre)}</b>? Dejará de verse en la web.`, boton: 'Eliminar', peligro: true });
    if (!si) return;
    try {
      await api(`/api/entrenadoras/${e.id}`, { metodo: 'DELETE' });
      toast('Eliminado del equipo');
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
      for (const { x, orden } of r.cambian) await api(`/api/entrenadoras/${x.id}`, { metodo: 'PUT', cuerpo: cuerpoDe(x, { orden }) });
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
      await api(`/api/entrenadoras/${id}`, { metodo: 'PUT', cuerpo: cuerpoDe(x, { estado }) });
      if (editando && editando.id === id) ed.setEditando(f => ({ ...f, estado }));
      toast(visible ? 'Se verá en la web' : 'Oculta: ya no se ve en la web');
    } catch (e) { advertencia('No se pudo cambiar', e.message); }
    setOcupado(false);
    cargar();
  }

  const fotoVista = editando ? (foto === undefined ? editando.foto : foto) : null;
  const nombreSede = (id) => { const s = sedes.find(x => String(x.id) === String(id)); return s ? s.nombre : ''; };
  const items = (lista || []).map(e => ({
    id: e.id, titulo: e.nombre, foto: e.foto, icono: 'fas fa-user', visible: e.estado === 'Activo',
    detalle: [e.especialidad, e.sede || 'Sin sede'].filter(Boolean).join(' · ')
  }));
  const previa = (lista || []).map(e => (editando && e.id === editando.id ? { ...e, ...editando, foto: fotoVista, sede: nombreSede(editando.sede_id) } : e));
  if (editando && !editando.id) previa.push({ ...editando, id: 'nuevo', foto: fotoVista, sede: nombreSede(editando.sede_id) });
  const visibles = previa.filter(e => e.estado === 'Activo' || (editando && (e.id === editando.id || e.id === 'nuevo')));

  return (
    <Pagina titulo="Equipo de entrenamiento" icono="fa-user-tie" sesion={sesion} ir={ir}>
      <div className="gf-web">
        <div className="gf-web-izq">
          <ListaWeb id="grid-entrenadoras" titulo="Equipo en la web" ayuda="Solo se ven los que actives" forma="redonda"
            items={items} cargando={lista === null} falla={falla} ocupado={ocupado}
            vacio="Aún no hay nadie en el equipo. Agrega a los entrenadores y entrenadoras para que se vean en la página web."
            elegido={editando && editando.id} alElegir={ed.elegir} alMover={mover} alVisible={cambiarVisible}
            textoAgregar="Agregar al equipo" alAgregar={ed.agregar} />

          {editando ? (
            <EditorWeb id="editor-entrenadora" titulo={editando.id ? `Editar ${editando.genero === 'Masculino' ? 'entrenador' : 'entrenadora'}` : 'Nueva persona del equipo'} alGuardar={guardar} alCancelar={ed.cancelar}
              alEliminar={editando.id ? eliminar : null} guardando={guardando}>
              <div className="gf-web-foto">
                <div className="gf-web-foto-caja" style={{ width: 84, height: 105, background: fotoVista ? '#FCE4EE' : undefined }}>
                  {fotoVista ? <img src={fotoVista} alt="" /> : <i className="fas fa-user fa-2x"></i>}
                </div>
                <div className="d-flex flex-column gap-1" style={{ minWidth: 0, flex: 1 }}>
                  <span className="fw-bold small">Foto (opcional)</span>
                  <span className="small text-muted">Al elegirla podrás encuadrar la cara. Si la subes <b>sin fondo</b> (PNG), en la web va sobre un fondo rosado. En Windows 11: app Fotos → Editar → Quitar fondo.</span>
                  <div className="d-flex flex-wrap gap-2 mt-1">
                    <label className="gf-web-boton-suave mb-0" style={{ cursor: 'pointer' }}>
                      <i className="fas fa-cloud-upload-alt"></i>{fotoVista ? 'Cambiar' : 'Subir foto'}
                      <input type="file" ref={archivo} className="d-none" accept="image/png,image/jpeg,image/webp" onChange={elegirFoto} />
                    </label>
                    {fotoVista ? <button type="button" className="gf-web-boton-suave" onClick={() => setPorRecortar(fotoVista)}><i className="fas fa-crop-alt"></i>Ajustar encuadre</button> : null}
                    {fotoVista ? <button type="button" className="gf-web-boton-suave text-danger" onClick={quitarFoto}><i className="fas fa-times"></i>Quitar</button> : null}
                  </div>
                </div>
              </div>
              <div className="row g-2">
                <div className="col-8"><Campo etiqueta="Nombre" valor={editando.nombre} alCambiar={poner('nombre')} validar="nombre" obligatorio clase="" /></div>
                <div className="col-4"><Selector etiqueta="Género" valor={editando.genero} alCambiar={poner('genero')} opciones={['Femenino', 'Masculino']} clase="" /></div>
              </div>
              <Campo etiqueta={<>Especialidad<span className="gf-web-cuenta">{editando.especialidad.length}/120</span></>} valor={editando.especialidad} alCambiar={poner('especialidad')} obligatorio maxLength={120} placeholder="Fuerza, funcional, baile..." clase="" />
              <div>
                <label className="form-label" htmlFor="ent_desc">Descripción<span className="gf-web-cuenta">{editando.descripcion.length}/500</span></label>
                <textarea id="ent_desc" className="form-control" rows={2} maxLength={500} placeholder="Algo que la describa" value={editando.descripcion} onChange={(ev) => poner('descripcion')(ev.target.value)}></textarea>
              </div>
              <Selector etiqueta="Sede" valor={editando.sede_id} alCambiar={poner('sede_id')} clase=""
                opciones={[{ valor: '', texto: 'Sin sede' }, ...sedes.map(s => ({ valor: String(s.id), texto: s.nombre }))]} />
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
              <h4>Equipo de entrenamiento</h4>
              <div className="esp-previa" style={{ gridTemplateColumns: `repeat(${movil ? 1 : 2}, minmax(0, 1fr))` }}>
                {visibles.map(e => (
                  <div key={e.id} className={`esp-previa-item ent-previa${editando && (e.id === editando.id || e.id === 'nuevo') ? ' gf-web-anillo' : ''}${e.estado === 'Activo' ? '' : ' oculto'}`}>
                    <div className="ent-previa-foto">{e.foto ? <img src={e.foto} alt="" /> : <i className="fas fa-user"></i>}</div>
                    <b className="small">{e.nombre || 'Nombre'}</b>
                    <span style={{ fontSize: 10.5, fontWeight: 800, color: '#AD5577' }}>{e.genero === 'Masculino' ? 'Entrenador' : 'Entrenadora'}{e.especialidad ? ' · ' + e.especialidad : ''}</span>
                    {e.sede ? <span style={{ fontSize: 10, color: '#6B6762' }}><i className="fas fa-map-marker-alt me-1"></i>{e.sede}</span> : null}
                    <span style={{ fontSize: 10, color: '#6B6762' }}>{e.descripcion || ''}</span>
                  </div>
                ))}
              </div>
              {editando && editando.estado !== 'Activo' ? <div className="gf-web-aviso-oculto rounded-3">Está oculta: no se verá en la web</div> : null}
            </div>
          ) : <div className="gf-web-previa-vacia">No hay nada visible en esta sección</div>)}
        </VistaPrevia>
      </div>

      <Recortador foto={porRecortar} proporcion={4 / 5} ancho={800} titulo="Encuadra la foto"
        alCancelar={() => setPorRecortar(null)} alListo={(recorte) => { setFoto(recorte); setPorRecortar(null); }} />
    </Pagina>
  );
}
