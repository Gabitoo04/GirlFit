// =============================================
// GIRL FIT - Módulo Sedes (se publican en la página web, sección Locales)
// =============================================
// MÓDULO MODELO de la migración a React: los demás siguen esta misma forma.
//   - Datos: api() + useTiempoReal() (si otra persona cambia algo, la lista se actualiza sola).
//   - Formulario en ventana (Modal de react-bootstrap) con los campos de componentes/Campos.jsx.
//   - Eliminar = borrado lógico en el servidor (la sede se oculta, no se borra de la base).
// Las rutas de la API y los mensajes son los mismos que el módulo antiguo (frontend/panel/js/sedes.js).
import { useCallback, useEffect, useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import Pagina from '../componentes/Pagina.jsx';
import { Campo, CampoNumero, Selector } from '../componentes/Campos.jsx';
import { AccionesFila, BotonesGuardar, Estado, EstadoVacio } from '../componentes/Ui.jsx';
import { api } from '../nucleo/api';
import { advertencia, confirmar, error, escaparHTML, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { ControlesPagina, usePaginaLocal } from '../componentes/Paginado.jsx';

const VACIA = { id: null, nombre: '', direccion: '', horario: '', telefono: '', latitud: '', longitud: '', orden: '', estado: 'Activo' };

export default function Sedes({ sesion, ir }) {
  const [sedes, setSedes] = useState(null); // null = cargando
  const [falla, setFalla] = useState('');
  const [editando, setEditando] = useState(null); // sede del formulario abierto (null = cerrado)
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    try { setSedes(await api('/api/sedes')); setFalla(''); } catch (e) { setFalla(e.message); }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);
  useTiempoReal(['sedes'], cargar);

  const abrir = (s) => setEditando(s
    ? { ...VACIA, ...s, latitud: s.latitud ?? '', longitud: s.longitud ?? '', orden: String(s.orden ?? '') }
    : { ...VACIA, orden: String((sedes || []).length + 1) });
  const poner = (campo) => (valor) => setEditando(e => ({ ...e, [campo]: valor }));

  async function guardar(ev) {
    ev.preventDefault();
    const { id, nombre, direccion, horario, telefono, latitud, longitud, orden, estado } = editando;
    setGuardando(true);
    try {
      await api(id ? `/api/sedes/${id}` : '/api/sedes', { metodo: id ? 'PUT' : 'POST', cuerpo: { nombre, direccion, horario, telefono, latitud, longitud, orden, estado } });
      setEditando(null);
      toast('Sede guardada');
      cargar();
    } catch (e) { advertencia('Revisa los datos', e.message); }
    setGuardando(false);
  }

  async function eliminar(s) {
    const si = await confirmar({ titulo: 'Eliminar sede', html: `¿Eliminar <b>${escaparHTML(s.nombre)}</b>? Dejará de verse en la web y sus entrenadoras quedarán sin sede. No se borra: queda oculta.`, boton: 'Eliminar', peligro: true });
    if (!si) return;
    try {
      await api(`/api/sedes/${s.id}`, { metodo: 'DELETE' });
      toast('Sede eliminada');
      cargar();
    } catch (e) { error('Error', e.message); }
  }

  const sinSedes = !falla && sedes !== null && !sedes.length;
  const OCULTA = 'd-none d-md-table-cell'; // columnas secundarias: se ocultan en celular

  const pagSedes = usePaginaLocal(sedes);
  return (
    <Pagina titulo="Sedes" icono="fa-map-marker-alt" sesion={sesion} ir={ir}
      ayuda="Las sedes activas se muestran en la página web (sección Locales) con su mapa."
      acciones={<button type="button" className="btn btn-gym fw-bold" onClick={() => abrir(null)}><i className="fas fa-plus me-2"></i>Nueva sede</button>}>
      {sinSedes ? (
        <div className="table-container mb-3">
          <EstadoVacio icono="fa-map-marker-alt" texto="Aún no hay sedes" detalle="Agrega tu primer local para que se vea en la página web." accion={{ texto: 'Agregar la primera sede', icono: 'fa-plus', onClick: () => abrir(null) }} />
        </div>
      ) : null}

      <div className="table-container" hidden={sinSedes}>
        <div className="table-responsive">
          <table className="table table-hover align-middle mb-0">
            <thead className="table-active"><tr><th className={OCULTA}>Orden</th><th>Sede</th><th className={OCULTA}>Dirección</th><th className={OCULTA}>Horario</th><th className={OCULTA}>Teléfono</th><th className={OCULTA}>Entrenadoras</th><th>Estado</th><th></th></tr></thead>
            <tbody id="tabla-sedes">
              {falla ? <tr><td colSpan={8} className="text-center text-danger py-4">{falla}</td></tr>
                : sedes === null ? <tr><td colSpan={8} className="text-center py-4">Cargando...</td></tr>
                  : pagSedes.filas.map(s => (
                    <tr key={s.id}>
                      <td className={OCULTA}>{s.orden}</td>
                      <td>
                        <strong>{s.nombre}</strong>
                        {s.latitud !== null ? <div><a className="small" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps?q=${s.latitud},${s.longitud}`}><i className="fas fa-map-marker-alt"></i> Ver mapa</a></div> : null}
                      </td>
                      <td className={OCULTA}>{s.direccion}</td>
                      <td className={`small ${OCULTA}`}>{s.horario || '-'}</td>
                      <td className={OCULTA}>{s.telefono || '-'}</td>
                      <td className={OCULTA}>{s.entrenadoras}</td>
                      <td><Estado tipo={s.estado === 'Activo' ? 'ok' : 'neutro'}>{s.estado}</Estado></td>
                      <td className="text-end">
                        <AccionesFila
                          acciones={[{ texto: 'Editar', icono: 'fa-edit', onClick: () => abrir(s) }]}
                          menu={[{ texto: 'Eliminar', icono: 'fa-trash', peligro: true, onClick: () => eliminar(s) }]} />
                      </td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
          <ControlesPagina lista={pagSedes} />
      </div>

      <Modal show={!!editando} onHide={() => setEditando(null)} centered>
        {editando ? (
          <form onSubmit={guardar}>
            <Modal.Header closeButton><Modal.Title className="fw-bold fs-5">{editando.id ? 'Editar sede' : 'Nueva sede'}</Modal.Title></Modal.Header>
            <Modal.Body>
              <Campo etiqueta="Nombre" valor={editando.nombre} alCambiar={poner('nombre')} obligatorio maxLength={120} placeholder="Girl Fit Miraflores" />
              <Campo etiqueta="Dirección" valor={editando.direccion} alCambiar={poner('direccion')} obligatorio maxLength={255} />
              <Campo etiqueta="Horario" valor={editando.horario} alCambiar={poner('horario')} maxLength={150} placeholder="Lun-Dom 5:00am - 11:00pm" />
              <Campo etiqueta="Teléfono (opcional)" tipo="tel" valor={editando.telefono} alCambiar={poner('telefono')} validar="celular" placeholder="9XXXXXXXX" />
              <div className="row g-2">
                <div className="col-6"><CampoNumero etiqueta="Latitud" valor={editando.latitud} alCambiar={poner('latitud')} decimales={6} negativos min={-90} max={90} placeholder="-12.121100" clase="" /></div>
                <div className="col-6"><CampoNumero etiqueta="Longitud" valor={editando.longitud} alCambiar={poner('longitud')} decimales={6} negativos min={-180} max={180} placeholder="-77.028200" clase="" /></div>
              </div>
              <small className="text-muted d-block mb-2">En Google Maps: clic derecho sobre el local y copia los dos números.</small>
              <div className="row g-2">
                <div className="col-6"><CampoNumero etiqueta="Orden en la web" valor={editando.orden} alCambiar={poner('orden')} min={0} max={999} clase="" /></div>
                <div className="col-6"><Selector etiqueta="Estado" valor={editando.estado} alCambiar={poner('estado')} opciones={['Activo', 'Inactivo']} clase="" /></div>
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
