// =============================================
// GIRL FIT - Módulo Clases: horario semanal, clases de un solo día y reservas semana a semana
// =============================================
// Una clase se repite cada semana o se dicta un solo día (con fecha, como un evento). Arriba se ven las sesiones
// de una semana con sus cupos; con las flechas se avanza a las semanas siguientes. Las clientas reservan desde la
// web hasta 30 días antes. Tiempo real: una reserva o cancelación desde la web actualiza los cupos sin recargar.
import { useCallback, useEffect, useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import Pagina from '../componentes/Pagina.jsx';
import { AccionesFila, BotonesGuardar, Estado, NombrePersona, FilasCargando, TarjetasCargando } from '../componentes/Ui.jsx';
import { Campo, CampoNumero, Selector } from '../componentes/Campos.jsx';
import { api } from '../nucleo/api';
import { advertencia, confirmar, error, escaparHTML, toast } from '../nucleo/avisos';
import { errorDe } from '../nucleo/validar';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { hoyTexto } from '../nucleo/util';
import { ControlesPagina, usePaginaLocal } from '../componentes/Paginado.jsx';
import { rangoFecha } from '../nucleo/fechas';
import './Clases.css';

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

// Hora de fin: "07:00" + 78 min -> "08:18"; y en texto para leer: "8:18 a. m."
function horaFin(inicio, minutos) {
  const [h, m] = String(inicio || '').split(':').map(Number);
  const n = Number(minutos);
  if (Number.isNaN(h) || Number.isNaN(m) || !(n >= 15 && n <= 240)) return ''; // misma regla que el servidor
  const t = h * 60 + m + n;
  return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}
const horaTexto = (h) => { const [hh, mm] = String(h).split(':').map(Number); return `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'a. m.' : 'p. m.'}`; };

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

  async function guardar(ev, confirmarCruce = false) {
    if (ev) ev.preventDefault();
    const { id, nombre, descripcion, tipo, dia, fecha, hora, duracion, cupos, entrenadora, sede, estado } = editando;
    { const e = errorDe('nombreCosa', nombre, true); if (e) return advertencia('Nombre de la clase', e); }
    if (tipo === 'unica' && !fecha) return advertencia('Falta la fecha', 'Elige el día en que se dictará la clase.');
    setGuardando(true);
    try {
      await api(id ? `/api/clases/${id}` : '/api/clases', {
        metodo: id ? 'PUT' : 'POST',
        cuerpo: { confirmar_cruce: confirmarCruce, nombre, descripcion, ...(tipo === 'unica' ? { fecha } : { dia_semana: dia, fecha: null }), hora_inicio: hora, duracion_min: duracion, cupos, entrenadora_id: entrenadora || null, sede_id: sede || null, estado }
      });
      setEditando(null);
      toast('Clase guardada');
      recargar();
    } catch (e) {
      // Se cruza con otra clase de la misma sede: puede ser otro salón, se pregunta antes de guardar igual
      if (e.estado === 409 && e.datos && e.datos.cruces) {
        setGuardando(false);
        const si = await confirmar({
          titulo: 'Se cruza con otra clase',
          html: `En la misma sede y a la misma hora ya está:<ul class="text-start mt-2 mb-2">${e.datos.cruces.map(c => `<li>${escaparHTML(c)}</li>`).join('')}</ul>¿Es en otro salón y quieres guardarla igual?`,
          boton: 'Guardar igual', icono: 'warning'
        });
        if (si) return guardar(null, true);
        return;
      }
      advertencia('Revisa los datos', e.message || 'No se pudo guardar');
    }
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

      {/* Semana (prototipo): flechas, resumen y una columna por día con sus clases */}
      <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
        <div className="cl-semana" role="group" aria-label="Cambiar de semana">
          <button type="button" aria-label="Semana anterior" disabled={desde <= hoy} onClick={() => setDesde(d => (sumarDias(d, -7) < hoy ? hoy : sumarDias(d, -7)))}><i className="fas fa-chevron-left"></i></button>
          <span>{desde === hoy ? 'Próximos 7 días' : `Del ${fechaCorta(desde)} al ${fechaCorta(hasta)}`}</span>
          <button type="button" aria-label="Semana siguiente" onClick={() => setDesde(d => sumarDias(d, 7))}><i className="fas fa-chevron-right"></i></button>
        </div>
        {desde !== hoy ? <button type="button" className="btn btn-sm btn-outline-dark fw-bold" onClick={() => setDesde(hoy)}>Volver a hoy</button> : null}
        {sesiones && sesiones.length ? (() => {
          const reservas = sesiones.reduce((t, x) => t + Number(x.reservadas || 0), 0);
          const cupos = sesiones.reduce((t, x) => t + Number(x.cupos || 0), 0);
          return (
            <div className="cl-resumen ms-auto">
              <div><i className="fas fa-calendar-check"></i><span>Clases</span><b>{sesiones.length}</b></div>
              <div><i className="fas fa-user-check"></i><span>Reservas</span><b>{reservas}</b></div>
              <div><i className="fas fa-chart-pie"></i><span>Ocupación</span><b>{cupos ? Math.round(reservas * 100 / cupos) : 0}%</b></div>
            </div>
          );
        })() : null}
      </div>
      <div className="cl-dias mb-4" id="sesiones-clases">
        {fallaSesiones ? <div className="text-danger">{fallaSesiones}</div>
          : sesiones === null ? <TarjetasCargando />
            : Array.from({ length: 7 }, (_, i) => sumarDias(desde, i)).map(fecha => {
              const delDia = sesiones.filter(x => x.fecha === fecha);
              const [a, m, d] = fecha.split('-').map(Number);
              const f = new Date(a, m - 1, d);
              return (
                <div key={fecha} className={`cl-dia${fecha === hoy ? ' hoy' : ''}`}>
                  <div className="cl-dia-cabecera">
                    <span className="cl-dia-nombre">{f.toLocaleDateString('es-PE', { weekday: 'short' })}</span>
                    <span className="cl-dia-fecha">{f.toLocaleDateString('es-PE', { day: '2-digit', month: 'short' })}</span>
                    {fecha === hoy ? <span className="cl-hoy">Hoy</span> : null}
                  </div>
                  {!delDia.length ? <div className="cl-vacio">Sin clases</div> : delDia.map(x => {
                    const pct = Math.min(100, Math.round((x.reservadas / x.cupos) * 100));
                    const llena = x.reservadas >= x.cupos;
                    return (
                      <button type="button" key={`${x.clase_id}-${x.fecha}`} className="cl-clase" onClick={() => verReservas(x)} title="Ver la lista de reservas">
                        <div className="cl-clase-arriba">
                          <span className="cl-hora">{x.hora}</span>
                          {x.unica ? <span className="cl-etiqueta unica">Un solo día</span> : null}
                          {llena ? <span className="cl-etiqueta llena">Llena</span> : null}
                        </div>
                        <span className="fw-bold cl-nombre">{x.nombre}</span>
                        {x.entrenadora || x.sede ? <span className="cl-quien"><i className="fas fa-user"></i>{[x.entrenadora, x.sede].filter(Boolean).join(' · ')}</span> : null}
                        <div className="cl-cupo">
                          <div className="cl-barra"><span className={pct >= 100 ? 'llena' : pct >= 75 ? 'casi' : ''} style={{ width: `${pct}%` }}></span></div>
                          <span>{x.reservadas}/{x.cupos}{x.en_espera ? ` · ${x.en_espera} en espera` : ''}</span>
                        </div>
                      </button>
                    );
                  })}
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
                <thead className="table-active"><tr><th>Fecha</th><th>Horario</th><th>Clase</th><th className="d-none d-md-table-cell">Quién la dicta</th><th className="d-none d-lg-table-cell">Sede</th><th>Cupos</th><th>Estado</th><th></th></tr></thead>
                <tbody>
                  {deUnDia.map(c => (
                    <tr key={c.id}>
                      <td>{(t => t.charAt(0).toUpperCase() + t.slice(1))(fechaLarga(c.fecha))}</td><td className="text-nowrap">{c.hora} a {c.hora_fin}</td>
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
            <thead className="table-active"><tr><th>Día</th><th>Horario</th><th>Clase</th><th className="d-none d-md-table-cell">Quién la dicta</th><th className="d-none d-lg-table-cell">Sede</th><th className="d-none d-md-table-cell">Duración</th><th>Cupos</th><th>Estado</th><th></th></tr></thead>
            <tbody id="tabla-clases">
              {fallaClases ? <tr><td colSpan={9} className="text-center text-danger py-4">{fallaClases}</td></tr>
                : semanales === null ? <FilasCargando columnas={9} />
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
                        <td>{c.dia}</td><td className="text-nowrap">{c.hora} a {c.hora_fin}</td>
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
                  ? <Campo etiqueta="Fecha" tipo="date" {...rangoFecha('proximo')} valor={editando.fecha} alCambiar={poner('fecha')} obligatorio min={hoy} clase="" />
                  : <Selector etiqueta="Día" valor={editando.dia} alCambiar={poner('dia')} opciones={DIAS} clase="" />}</div>
                <div className="col-6"><Campo etiqueta="Hora de inicio" tipo="time" valor={editando.hora} alCambiar={poner('hora')} obligatorio clase="" /></div>
                <div className="col-6"><CampoNumero etiqueta="Duración (min)" valor={editando.duracion} alCambiar={poner('duracion')} min={15} max={240} maxLength={3} obligatorio clase="" /></div>
                <div className="col-6"><CampoNumero etiqueta="Cupos" valor={editando.cupos} alCambiar={poner('cupos')} min={1} max={500} obligatorio clase="" /></div>
                <div className="col-6"><Selector etiqueta="Quién la dicta" valor={editando.entrenadora} alCambiar={poner('entrenadora')} opciones={opcionesDe(entrenadoras)} clase="" /></div>
                <div className="col-6"><Selector etiqueta="Sede" valor={editando.sede} alCambiar={poner('sede')} opciones={opcionesDe(sedes)} clase="" /></div>
                <div className="col-6"><Selector etiqueta="Estado" valor={editando.estado} alCambiar={poner('estado')} opciones={['Activa', 'Inactiva']} clase="" /></div>
              </div>
              {horaFin(editando.hora, editando.duracion)
                ? <div className="small mt-2"><i className="fas fa-hourglass-end me-1 text-muted"></i>Termina a las <b>{horaTexto(horaFin(editando.hora, editando.duracion))}</b></div>
                : null}
              <small className="text-muted d-block mt-1">{editando.tipo === 'unica'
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
