// =============================================
// GIRL FIT - Módulo Sedes (se publican en la página web, sección Locales)
// =============================================
// Diseño del prototipo (sección Página web): lista a la izquierda (subir/bajar y visible en la web), editor debajo y
// vista previa de "Locales" a la derecha.
//   - Datos: api() + useTiempoReal() (si otra persona cambia algo, la lista se actualiza sola).
//   - Eliminar = borrado lógico en el servidor (la sede se oculta, no se borra de la base).
// Las rutas de la API y los mensajes son los mismos de siempre.
import { useCallback, useEffect, useState } from 'react';
import Pagina from '../componentes/Pagina.jsx';
import { Campo, CampoNumero } from '../componentes/Campos.jsx';
import { EditorWeb, Interruptor, ListaWeb, VistaPrevia, reordenar, useEdicionWeb } from '../componentes/SeccionWeb.jsx';
import { api } from '../nucleo/api';
import { advertencia, confirmar, error, escaparHTML, toast } from '../nucleo/avisos';
import { errorDe } from '../nucleo/validar';
import { useTiempoReal } from '../nucleo/tiempoReal';

const VACIA = { id: null, nombre: '', direccion: '', horario: '', telefono: '', latitud: '', longitud: '', orden: '', estado: 'Activo' };
const conMapa = (s) => s.latitud !== null && s.latitud !== undefined && String(s.latitud) !== '' && String(s.longitud ?? '') !== '';

export default function Sedes({ sesion, ir }) {
  const [sedes, setSedes] = useState(null); // null = cargando
  const [falla, setFalla] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    try { setSedes(await api('/api/sedes')); setFalla(''); } catch (e) { setFalla(e.message); }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);
  useTiempoReal(['sedes'], cargar);

  const ed = useEdicionWeb({
    lista: sedes,
    aFormulario: (s) => ({ ...VACIA, id: s.id, nombre: s.nombre || '', direccion: s.direccion || '', horario: s.horario || '', telefono: s.telefono || '', latitud: s.latitud ?? '', longitud: s.longitud ?? '', orden: String(s.orden ?? ''), estado: s.estado }),
    vacio: () => ({ ...VACIA, orden: String((sedes || []).length + 1) })
  });
  const { editando, poner } = ed;

  const cuerpoDe = (x, cambios = {}) => ({ nombre: x.nombre, direccion: x.direccion, horario: x.horario || '', telefono: x.telefono || '', latitud: x.latitud ?? '', longitud: x.longitud ?? '', orden: x.orden, estado: x.estado, ...cambios });

  async function guardar(ev) {
    ev.preventDefault();
    const { id } = editando;
    { const e = errorDe('nombreCosa', editando.nombre, true); if (e) return advertencia('Nombre de la sede', e); }
    setGuardando(true);
    try {
      await api(id ? `/api/sedes/${id}` : '/api/sedes', { metodo: id ? 'PUT' : 'POST', cuerpo: cuerpoDe(editando) });
      ed.guardado(id);
      toast('Sede guardada');
      await cargar();
    } catch (e) { advertencia('Revisa los datos', e.message); }
    setGuardando(false);
  }

  async function eliminar() {
    const s = editando;
    const si = await confirmar({ titulo: 'Eliminar sede', html: `¿Eliminar <b>${escaparHTML(s.nombre)}</b>? Dejará de verse en la web y su equipo de entrenamiento quedará sin sede.`, boton: 'Eliminar', peligro: true });
    if (!si) return;
    try {
      await api(`/api/sedes/${s.id}`, { metodo: 'DELETE' });
      toast('Sede eliminada');
      ed.setEditando(null);
      cargar();
    } catch (e) { error('Error', e.message); }
  }

  async function mover(id, paso) {
    const r = reordenar(sedes, id, paso);
    if (!r) return;
    setOcupado(true);
    setSedes(r.nueva);
    try {
      for (const { x, orden } of r.cambian) await api(`/api/sedes/${x.id}`, { metodo: 'PUT', cuerpo: cuerpoDe(x, { orden }) });
      if (editando && editando.id) { const yo = r.nueva.find(x => x.id === editando.id); if (yo) ed.setEditando(f => ({ ...f, orden: String(yo.orden) })); }
    } catch (e) { advertencia('No se pudo cambiar el orden', e.message); }
    setOcupado(false);
    cargar();
  }

  async function cambiarVisible(id, visible) {
    const x = sedes.find(s => s.id === id);
    const estado = visible ? 'Activo' : 'Inactivo';
    setOcupado(true);
    try {
      await api(`/api/sedes/${id}`, { metodo: 'PUT', cuerpo: cuerpoDe(x, { estado }) });
      if (editando && editando.id === id) ed.setEditando(f => ({ ...f, estado }));
      toast(visible ? 'Se verá en la web' : 'Oculta: ya no se ve en la web');
    } catch (e) { advertencia('No se pudo cambiar', e.message); }
    setOcupado(false);
    cargar();
  }

  const items = (sedes || []).map(s => ({
    id: s.id, titulo: s.nombre, icono: 'fas fa-map-marker-alt', visible: s.estado === 'Activo',
    detalle: [s.direccion, `${s.entrenadoras || 0} ${Number(s.entrenadoras) === 1 ? 'persona del equipo' : 'personas del equipo'}`, conMapa(s) ? null : 'sin mapa'].filter(Boolean).join(' · ')
  }));
  const previa = (sedes || []).map(s => (editando && s.id === editando.id ? { ...s, ...editando } : s));
  if (editando && !editando.id) previa.push({ ...editando, id: 'nuevo' });
  const visibles = previa.filter(s => s.estado === 'Activo' || (editando && (s.id === editando.id || s.id === 'nuevo')));

  return (
    <Pagina titulo="Sedes" icono="fa-map-marker-alt" sesion={sesion} ir={ir}>
      <div className="gf-web">
        <div className="gf-web-izq">
          <ListaWeb id="tabla-sedes" titulo="Sedes en la web" ayuda="Se muestran en Locales, con su mapa"
            items={items} cargando={sedes === null} falla={falla} ocupado={ocupado}
            vacio="Aún no hay sedes. Agrega tu primer local para que se vea en la página web."
            elegido={editando && editando.id} alElegir={ed.elegir} alMover={mover} alVisible={cambiarVisible}
            textoAgregar="Agregar sede" alAgregar={ed.agregar} />

          {editando ? (
            <EditorWeb id="editor-sede" titulo={editando.id ? 'Editar sede' : 'Nueva sede'} alGuardar={guardar} alCancelar={ed.cancelar}
              alEliminar={editando.id ? eliminar : null} guardando={guardando}>
              <Campo etiqueta="Nombre" valor={editando.nombre} alCambiar={poner('nombre')} obligatorio maxLength={120} placeholder="Girl Fit Miraflores" clase="" />
              <Campo etiqueta="Dirección" valor={editando.direccion} alCambiar={poner('direccion')} obligatorio maxLength={255} placeholder="Av. Larco 812, Miraflores" clase="" />
              <div className="row g-2">
                <div className="col-sm-7"><Campo etiqueta="Horario" valor={editando.horario} alCambiar={poner('horario')} maxLength={150} placeholder="Lun-Dom 5:00am - 11:00pm" clase="" /></div>
                <div className="col-sm-5"><Campo etiqueta="Teléfono (opcional)" tipo="tel" valor={editando.telefono} alCambiar={poner('telefono')} validar="celular" placeholder="9XXXXXXXX" clase="" /></div>
              </div>
              <div>
                <div className="row g-2">
                  <div className="col-6"><CampoNumero etiqueta="Latitud" valor={editando.latitud} alCambiar={poner('latitud')} decimales={6} negativos min={-90} max={90} placeholder="-12.121100" clase="" /></div>
                  <div className="col-6"><CampoNumero etiqueta="Longitud" valor={editando.longitud} alCambiar={poner('longitud')} decimales={6} negativos min={-180} max={180} placeholder="-77.028200" clase="" /></div>
                </div>
                <small className="text-muted d-block mt-1">En Google Maps: clic derecho sobre el local y copia los dos números. Con ellos se muestra el mapa en la web y se centran las direcciones del delivery.</small>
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
          {() => (visibles.length ? (
            <div className="gf-web-previa-cuerpo">
              <h4>Locales</h4>
              {visibles.map(s => (
                <div key={s.id} className={`sed-previa${editando && (s.id === editando.id || s.id === 'nuevo') ? ' gf-web-anillo' : ''}${s.estado === 'Activo' ? '' : ' oculto'}`}>
                  <div className="sed-previa-mapa"><i className="fas fa-map-marker-alt"></i></div>
                  <div className="d-flex flex-column gap-1" style={{ minWidth: 0 }}>
                    <b style={{ fontSize: 12.5 }}>{s.nombre || 'Nombre de la sede'}</b>
                    <span style={{ fontSize: 10.5, color: '#6B6762' }}>{s.direccion}</span>
                    {s.horario ? <span style={{ fontSize: 10.5, color: '#6B6762' }}>{s.horario}</span> : null}
                    {conMapa(s) ? <a style={{ fontSize: 10.5, fontWeight: 800, color: '#AD5577' }} target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps?q=${s.latitud},${s.longitud}`}>Ver en el mapa →</a>
                      : <span style={{ fontSize: 10.5, fontWeight: 800, color: '#9A6B00' }}>Sin mapa: falta latitud y longitud</span>}
                  </div>
                </div>
              ))}
              {editando && editando.estado !== 'Activo' ? <div className="gf-web-aviso-oculto rounded-3">Esta sede está oculta: no se verá en la web</div> : null}
            </div>
          ) : <div className="gf-web-previa-vacia">No hay nada visible en esta sección</div>)}
        </VistaPrevia>
      </div>
    </Pagina>
  );
}
