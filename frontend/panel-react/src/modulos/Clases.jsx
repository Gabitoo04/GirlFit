// =============================================
// GIRL FIT - Módulo Clases: horario semanal, clases de un solo día y reservas semana a semana
// =============================================
// Una clase se repite cada semana o se dicta un solo día (con fecha, como un evento). Arriba se ven las sesiones
// de una semana con sus cupos; con las flechas se avanza a las semanas siguientes. Las clientas reservan desde la
// web hasta 30 días antes. Tiempo real: una reserva o cancelación desde la web actualiza los cupos sin recargar.
import { useCallback, useEffect, useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import Pagina from '../componentes/Pagina.jsx';
import { AccionesFila, BotonesGuardar, Estado, NombrePersona } from '../componentes/Ui.jsx';
import { Campo, CampoNumero, Selector } from '../componentes/Campos.jsx';
import { api } from '../nucleo/api';
import { advertencia, confirmar, error, escaparHTML, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { hoyTexto } from '../nucleo/util';
import { ControlesPagina, usePaginaLocal } from '../componentes/Paginado.jsx';

// "2026-10-21" -> "Mié, 21 oct" (primera letra en mayúscula)
const fechaCorta = (f) => {
  const [a, m, d] = f.split('-').map(Number);
  const t = new Date(a, m - 1, d).toLocaleDateString('es-PE', { weekday: 'short', day: 'numeric', month: 'short' });
  return t.charAt(0).toUpperCase() + t.slice(1);
};

// "2026-11-02" + 7 -> "2026-11-09"
const sumarDias = (f, n) => { const [a, m, d] = f.split('-').map(Number); return hoyTexto(new Date(a, m - 1, d + n)); };
// "2026-11-13" -> "viernes 13 de noviembre"
const fechaLarga = (f) => { const [a, m, d] = f.split('-').map(Number); return new Date(a, m - 1, d).toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' }); };

const DIAS = [
  { valor: '1', texto: 'Lunes' }, { valor: '2', texto: 'Martes' }, { valor: '3', texto: 'Miércoles' }, { valor: '4', texto: 'Jueves' },
  { valor: '5', texto: 'Viernes' }, { valor: '6', texto: 'Sábado' }, { valor: '7', texto: 'Domingo' }
];

const VACIA = { id: null, nombre: '', descripcion: '', tipo: 'semanal', dia: '1', fecha: '', hora: '19:00', duracion: '60', cupos: '20', entrenadora: '', sede: '', estado: 'Activa' };
const TIPOS = [{ valor: 'semanal', texto: 'Se repite cada semana' }, { valor: 'unica', texto: 'Un solo día (fecha exacta)' }];

export default function Clases({ sesion, ir }) {
  const [sesiones, setSesiones] = useState(null); // null = cargando
  const [fallaSesiones, setFallaSesiones] = useState('');
  const [clases, setClases] = useState(null);
  const [fallaClases, setFallaClases] = useState('');
  const [entrenadoras, setEntrenadoras] = useState([]);
  const [sedes, setSedes] = useState([]);
  const [editando, setEditando] = useState(null); // formulario abierto (null = cerrado)
  const [guardando, setGuardando] = useState(false);
  const [reservas, setReservas] = useState(null); // { titulo, lista } de la ventana "Lista"
  const hoy = hoyTexto();
  const [desde, setDesde] = useState(hoy); // primer día de la semana que se ve arriba

  const cargarSesiones = useCallback(async () => {
    try { setSesiones(await api(`/api/clases/sesiones?desde=${desde}`)); setFallaSesiones(''); } catch (e) { setFallaSesiones(e.message || 'No se pudo cargar'); }
  }, [desde]);
  const cargarClases = useCallback(async () => {
    try { setClases(await api('/api/clases')); setFallaClases(''); } catch (e) { setFallaClases(e.message || 'No se pudo cargar'); }
  }, []);
  const recargar = useCallback(() => { cargarSesiones(); cargarClases(); }, [cargarSesiones, cargarClases]);

  useEffect(() => { recargar(); }, [recargar]);
  // Entrenadoras y sedes (listas públicas: no exigen el permiso de esos módulos)
  useEffect(() => {
    api('/api/publico/entrenadoras').then(setEntrenadoras).catch(() => { /* queda "Sin asignar" */ });
    api('/api/publico/sedes').then(setSedes).catch(() => { /* queda "Sin asignar" */ });
  }, []);
  useTiempoReal(['clases'], recargar);

  const abrir = (c) => setEditando(c
    ? { id: c.id, nombre: c.nombre || '', descripcion: c.descripcion || '', tipo: c.fecha ? 'unica' : 'semanal', fecha: c.fecha || '', dia: String(c.dia_semana || 1), hora: c.hora || '19:00', duracion: String(c.duracion_min || 60), cupos: String(c.cupos || 20), entrenadora: String(c.entrenadora_id || ''), sede: String(c.sede_id || ''), estado: c.estado || 'Activa' }
    : { ...VACIA });
  const poner = (campo) => (valor) => setEditando(e => ({ ...e, [campo]: valor }));

  async function guardar(ev) {
    ev.preventDefault();
    const { id, nombre, descripcion, tipo, dia, fecha, hora, duracion, cupos, entrenadora, sede, estado } = editando;
    if (tipo === 'unica' && !fecha) return advertencia('Falta la fecha', 'Elige el día en que se dictará la clase.');
    setGuardando(true);
    try {
      await api(id ? `/api/clases/${id}` : '/api/clases', {
        metodo: id ? 'PUT' : 'POST',
        cuerpo: { nombre, descripcion, ...(tipo === 'unica' ? { fecha } : { dia_semana: dia, fecha: null }), hora_inicio: hora, duracion_min: duracion, cupos, entrenadora_id: entrenadora || null, sede_id: sede || null, estado }
      });
      setEditando(null);
      toast('Clase guardada');
      recargar();
    } catch (e) { advertencia('Revisa los datos', e.message || 'No se pudo guardar'); }
    setGuardando(false);
  }

  async function eliminar(c) {
    const si = await confirmar({ titulo: `¿Eliminar ${escaparHTML(c.nombre)}?`, texto: 'Se cancelan sus reservas futuras y se avisa por correo a esas clientas. La clase deja de verse en el horario.', boton: 'Eliminar', peligro: true });
    if (!si) return;
    try {
      const d = await api(`/api/clases/${c.id}`, { metodo: 'DELETE' });
      toast(d.reservas_canceladas ? `Clase eliminada; ${d.reservas_canceladas} reserva(s) canceladas` : 'Clase eliminada');
      recargar();
    } catch (e) { error('No se pudo eliminar', e.message || ''); }
  }

  async function verReservas(s) {
    let lista = [];
    try { lista = await api(`/api/clases/${s.clase_id}/reservas?fecha=${s.fecha}`); } catch (e) { lista = []; }
    setReservas({ titulo: `${s.nombre} · ${fechaCorta(s.fecha)}`, lista: Array.isArray(lista) ? lista : [] });
  }

  const opcionesDe = (lista) => [{ valor: '', texto: 'Sin asignar' }, ...lista.map(x => ({ valor: String(x.id), texto: x.nombre }))];

  const semanales = clases ? clases.filter(c => !c.fecha) : null;
  const deUnDia = clases ? clases.filter(c => c.fecha && c.fecha >= hoy) : [];
  const pagClases = usePaginaLocal(semanales);
  const hasta = sumarDias(desde, 6);
  return (
    <Pagina titulo="Clases" icono="fa-calendar-alt" sesion={sesion} ir={ir}
      ayuda="Arma el horario semanal o crea clases de un solo día; las clientas reservan desde la página web hasta 30 días antes."
      acciones={<button type="button" className="btn btn-gym fw-bold" onClick={() => abrir(null)}><i className="fas fa-plus me-2"></i>Nueva clase</button>}>

      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <h5 className="fw-bold mb-0"><i className="fas fa-clock me-2" style={{ color: 'var(--gf-pink)' }}></i>
          {desde === hoy ? 'Próximos 7 días' : `Del ${fechaCorta(desde)} al ${fechaCorta(hasta)}`}</h5>
        <div className="btn-group" role="group" aria-label="Cambiar de semana">
          <button type="button" className="btn btn-outline-secondary btn-sm" disabled={desde <= hoy} onClick={() => setDesde(d => (sumarDias(d, -7) < hoy ? hoy : sumarDias(d, -7)))}><i className="fas fa-chevron-left me-1"></i>Anterior</button>
          <button type="button" className="btn btn-outline-secondary btn-sm" disabled={desde === hoy} onClick={() => setDesde(hoy)}>Hoy</button>
          <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setDesde(d => sumarDias(d, 7))}>Siguiente<i className="fas fa-chevron-right ms-1"></i></button>
        </div>
      </div>
      <div className="row g-3 mb-4" id="sesiones-clases">
        {fallaSesiones ? <div className="col-12 text-danger">{fallaSesiones}</div>
          : sesiones === null ? <div className="col-12 text-muted">Cargando...</div>
            : !sesiones.length ? <div className="col-12 text-muted">No hay clases en estos 7 días. Crea una con "Nueva clase" o pasa a la semana siguiente.</div>
              : sesiones.map(s => {
                const pct = Math.min(100, Math.round((s.reservadas / s.cupos) * 100));
                const color = pct >= 100 ? 'bg-danger' : pct >= 75 ? 'bg-warning' : 'bg-success';
                return (
                  <div className="col-md-6 col-xl-4" key={`${s.clase_id}-${s.fecha}`}>
                    <div className="table-container h-100 p-3">
                      <div className="d-flex justify-content-between align-items-start gap-2">
                        <div>
                          <div className="fw-bold">{s.nombre}{s.unica ? <span className="badge rounded-pill text-bg-warning ms-2">Un solo día</span> : null}</div>
                          <div className="small text-muted">{fechaCorta(s.fecha)} · {s.hora} · {s.duracion_min} min</div>
                          <div className="small text-muted">{[s.entrenadora, s.sede].filter(Boolean).join(' · ')}</div>
                        </div>
                        <button type="button" className="btn btn-sm btn-outline-secondary text-nowrap" onClick={() => verReservas(s)}><i className="fas fa-list me-1"></i>Lista</button>
                      </div>
                      <div className="progress mt-2" style={{ height: 8 }}><div className={`progress-bar ${color}`} style={{ width: `${pct}%` }}></div></div>
                      <div className="small mt-1">{s.reservadas}/{s.cupos} reservadas{s.en_espera ? <> · <b>{s.en_espera} en espera</b></> : null}</div>
                    </div>
                  </div>
                );
              })}
      </div>

      {deUnDia.length ? (
        <>
          <h5 className="fw-bold mb-3"><i className="fas fa-star me-2" style={{ color: 'var(--gf-pink)' }}></i>Clases de un solo día</h5>
          <div className="table-container mb-4">
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0">
                <thead className="table-active"><tr><th>Fecha</th><th>Hora</th><th>Clase</th><th className="d-none d-md-table-cell">Entrenadora</th><th className="d-none d-lg-table-cell">Sede</th><th>Cupos</th><th>Estado</th><th></th></tr></thead>
                <tbody>
                  {deUnDia.map(c => (
                    <tr key={c.id}>
                      <td>{(t => t.charAt(0).toUpperCase() + t.slice(1))(fechaLarga(c.fecha))}</td><td>{c.hora}</td>
                      <td><strong>{c.nombre}</strong>{c.descripcion ? <div className="small text-muted">{c.descripcion}</div> : null}</td>
                      <td className="d-none d-md-table-cell">{c.entrenadora || '-'}</td><td className="d-none d-lg-table-cell">{c.sede || '-'}</td>
                      <td>{c.cupos}</td>
                      <td><Estado tipo={c.estado === 'Activa' ? 'ok' : 'neutro'}>{c.estado}</Estado></td>
                      <td className="text-end">
                        <AccionesFila
                          acciones={[{ texto: 'Editar', icono: 'fa-edit', onClick: () => abrir(c) }]}
                          menu={[{ texto: 'Eliminar', icono: 'fa-trash', peligro: true, onClick: () => eliminar(c) }]} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : null}

      <h5 className="fw-bold mb-3"><i className="fas fa-calendar-week me-2" style={{ color: 'var(--gf-pink)' }}></i>Horario semanal</h5>
      <div className="table-container">
        <div className="table-responsive">
          <table className="table table-hover align-middle mb-0">
            <thead className="table-active"><tr><th>Día</th><th>Hora</th><th>Clase</th><th className="d-none d-md-table-cell">Entrenadora</th><th className="d-none d-lg-table-cell">Sede</th><th className="d-none d-md-table-cell">Duración</th><th>Cupos</th><th>Estado</th><th></th></tr></thead>
            <tbody id="tabla-clases">
              {fallaClases ? <tr><td colSpan={9} className="text-center text-danger py-4">{fallaClases}</td></tr>
                : semanales === null ? <tr><td colSpan={9} className="text-center py-4">Cargando...</td></tr>
                  : !semanales.length ? <tr><td colSpan={9} className="p-0 border-0">
                      <div className="estado-vacio">
                        <i className="fas fa-calendar-plus"></i>
                        <p className="fw-semibold mb-1">Aún no hay clases semanales en el horario</p>
                        <p className="small text-muted mb-3">Crea la primera y aparecerá en la página web para que las clientas reserven.</p>
                        <button type="button" className="btn btn-gym btn-lg fw-bold" onClick={() => abrir(null)}><i className="fas fa-plus me-2"></i>Crear la primera clase</button>
                      </div>
                    </td></tr>
                    : pagClases.filas.map(c => (
                      <tr key={c.id}>
                        <td>{c.dia}</td><td>{c.hora}</td>
                        <td><strong>{c.nombre}</strong>{c.descripcion ? <div className="small text-muted">{c.descripcion}</div> : null}</td>
                        <td className="d-none d-md-table-cell">{c.entrenadora || '-'}</td><td className="d-none d-lg-table-cell">{c.sede || '-'}</td>
                        <td className="d-none d-md-table-cell">{c.duracion_min} min</td><td>{c.cupos}</td>
                        <td><Estado tipo={c.estado === 'Activa' ? 'ok' : 'neutro'}>{c.estado}</Estado></td>
                        <td className="text-end">
                          <AccionesFila
                            acciones={[{ texto: 'Editar', icono: 'fa-edit', onClick: () => abrir(c) }]}
                            menu={[{ texto: 'Eliminar', icono: 'fa-trash', peligro: true, onClick: () => eliminar(c) }]} />
                        </td>
                      </tr>
                    ))}
            </tbody>
          </table>
        </div>
          <ControlesPagina lista={pagClases} />
      </div>

      <Modal show={!!editando} onHide={() => setEditando(null)} centered>
        {editando ? (
          <form onSubmit={guardar}>
            <Modal.Header closeButton><Modal.Title className="fw-bold fs-5">{editando.id ? 'Editar clase' : 'Nueva clase'}</Modal.Title></Modal.Header>
            <Modal.Body>
              <Campo etiqueta="Nombre" valor={editando.nombre} alCambiar={poner('nombre')} obligatorio maxLength={100} placeholder="Baile, Funcional, Yoga..." />
              <Campo etiqueta="Descripción (opcional)" valor={editando.descripcion} alCambiar={poner('descripcion')} maxLength={300} />
              <Selector etiqueta="¿Cuándo se dicta?" valor={editando.tipo} alCambiar={poner('tipo')} opciones={TIPOS} />
              <div className="row g-2">
                <div className="col-6">{editando.tipo === 'unica'
                  ? <Campo etiqueta="Fecha" tipo="date" valor={editando.fecha} alCambiar={poner('fecha')} obligatorio min={hoy} clase="" />
                  : <Selector etiqueta="Día" valor={editando.dia} alCambiar={poner('dia')} opciones={DIAS} clase="" />}</div>
                <div className="col-6"><Campo etiqueta="Hora de inicio" tipo="time" valor={editando.hora} alCambiar={poner('hora')} obligatorio clase="" /></div>
                <div className="col-6"><CampoNumero etiqueta="Duración (min)" valor={editando.duracion} alCambiar={poner('duracion')} min={15} max={240} obligatorio clase="" /></div>
                <div className="col-6"><CampoNumero etiqueta="Cupos" valor={editando.cupos} alCambiar={poner('cupos')} min={1} max={500} obligatorio clase="" /></div>
                <div className="col-6"><Selector etiqueta="Entrenadora" valor={editando.entrenadora} alCambiar={poner('entrenadora')} opciones={opcionesDe(entrenadoras)} clase="" /></div>
                <div className="col-6"><Selector etiqueta="Sede" valor={editando.sede} alCambiar={poner('sede')} opciones={opcionesDe(sedes)} clase="" /></div>
                <div className="col-6"><Selector etiqueta="Estado" valor={editando.estado} alCambiar={poner('estado')} opciones={['Activa', 'Inactiva']} clase="" /></div>
              </div>
              <small className="text-muted d-block mt-2">{editando.tipo === 'unica'
                ? (editando.fecha ? `Se dictará solo el ${fechaLarga(editando.fecha)}. Las clientas pueden reservarla desde 30 días antes.` : 'Para eventos o clases especiales, como un taller o una clase con invitada.')
                : 'Se dicta todas las semanas ese día y a esa hora.'}</small>
            </Modal.Body>
            <Modal.Footer>
              <BotonesGuardar alCancelar={() => setEditando(null)} guardando={guardando} />
            </Modal.Footer>
          </form>
        ) : null}
      </Modal>

      <Modal show={!!reservas} onHide={() => setReservas(null)} centered size="lg">
        {reservas ? (
          <>
            <Modal.Header closeButton><Modal.Title className="fw-bold fs-5">{reservas.titulo}</Modal.Title></Modal.Header>
            <Modal.Body>
              {!reservas.lista.length ? <p className="text-muted">Aún no hay reservas.</p> : (
                <table className="table table-sm text-start small">
                  <thead><tr><th>#</th><th>Clienta</th><th>DNI</th><th>Celular</th><th>Estado</th></tr></thead>
                  <tbody>
                    {reservas.lista.map((r, i) => (
                      <tr key={i}>
                        <td>{i + 1}</td><td><NombrePersona nombre={r.nombre} /></td><td>{r.documento || '-'}</td><td>{r.telefono || '-'}</td>
                        <td><Estado tipo={r.estado === 'Reservada' ? 'ok' : 'aviso'}>{r.estado}</Estado></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Modal.Body>
            <Modal.Footer><button type="button" className="btn btn-primary" onClick={() => setReservas(null)}>Cerrar</button></Modal.Footer>
          </>
        ) : null}
      </Modal>
    </Pagina>
  );
}
