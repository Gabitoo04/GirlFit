// =============================================
// GIRL FIT - Módulo Usuarios (personal del gimnasio) + Asistencia del personal
// =============================================
// Migrado de frontend/panel/js/usuarios.js y frontend/panel/js/asistenciaPersonal.js (misma API y mismos mensajes).
//   - Usuarios: nombres y apellidos en dos campos, DNI, celular, correo, contraseña, perfil y estado.
//   - Asistencia del personal: entradas y salidas marcadas con la cámara (tiempo real, área 'personal').
// Eliminar = borrado lógico en el servidor (el usuario se oculta, no se borra de la base).
import { useCallback, useEffect, useMemo, useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import Pagina from '../componentes/Pagina.jsx';
import { Campo, Selector } from '../componentes/Campos.jsx';
import { CamposNombre } from '../componentes/Varios.jsx';
import { api } from '../nucleo/api';
import { confirmar, error, escaparHTML, Swal, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { dividirNombre, hoyTexto, unirNombre } from '../nucleo/util';

const VACIO = { id: null, nombres: '', apellidos: '', dni: '', celular: '', correo: '', password: '', perfil: '', estado: 'Activo' };

// ---------- Utilidades de la asistencia ----------
const menosDias = (f, n) => { const d = new Date(f + 'T12:00:00'); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
const horas = (min) => `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`;
const fechaCorta = (f) => { const [a, m, d] = f.split('-'); return `${d}/${m}/${a}`; };

// Foto del trabajador o sus iniciales
function Avatar({ u, clase = '' }) {
  const ini = String(u.nombre || '').trim().split(/\s+/).slice(0, 2).map(p => p[0] || '').join('').toUpperCase();
  return (
    <span className={`gf-avatar ${clase}`} aria-hidden="true">
      {u.tiene_foto ? <img src={`/api/mi-perfil/foto/${u.usuario_id || u.id}?v=${u.foto_version}`} alt="" /> : <span>{ini}</span>}
    </span>
  );
}

export default function Usuarios({ sesion, ir }) {
  // ---------- Usuarios ----------
  const [usuarios, setUsuarios] = useState(null); // null = cargando
  const [perfiles, setPerfiles] = useState([]);
  const [busqueda, setBusqueda] = useState('');
  const [editando, setEditando] = useState(null); // usuario del formulario abierto (null = cerrado)
  const [guardando, setGuardando] = useState(false);

  const cargarUsuarios = useCallback(async () => {
    try {
      const data = await api('/api/usuarios');
      setUsuarios(data.filter(u => u.estado !== 'Eliminado'));
    } catch (e) { console.error(e); setUsuarios(l => l || []); }
  }, []);
  const cargarPerfiles = useCallback(async () => {
    try { setPerfiles(await api('/api/perfiles')); } catch (e) { console.error(e); }
  }, []);
  useEffect(() => { cargarUsuarios(); cargarPerfiles(); }, [cargarUsuarios, cargarPerfiles]);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q || !usuarios) return usuarios;
    return usuarios.filter(u => [u.nombre, u.correo, u.perfil, u.dni || '-', u.celular || '-', u.estado,
      u.fecha_registro ? new Date(u.fecha_registro).toLocaleDateString() : 'N/A'].join(' ').toLowerCase().includes(q));
  }, [usuarios, busqueda]);

  const abrir = (u) => {
    if (!u) { setEditando({ ...VACIO, perfil: perfiles.length ? perfiles[0].nombre : '' }); return; }
    const partes = dividirNombre(u.nombre);
    setEditando({ id: u.id, nombres: partes.nombres, apellidos: partes.apellidos, dni: u.dni || '', celular: u.celular || '', correo: u.correo || '', password: '', perfil: u.perfil, estado: u.estado });
  };
  const poner = (campo) => (valor) => setEditando(e => ({ ...e, [campo]: valor }));

  async function guardar(ev) {
    ev.preventDefault();
    const { id, nombres, apellidos, correo, perfil, dni, celular, estado, password } = editando;
    const data = { nombre: unirNombre(nombres, apellidos), correo, perfil, dni, celular, estado };
    if (!/^[a-zA-ZáéíóúÁÉÍÓÚñÑ\s]+$/.test(data.nombre)) {
      toast('El nombre solo puede contener letras y espacios', 'error');
      return;
    }
    if (password) data.password = password;
    setGuardando(true);
    try {
      await api(id ? `/api/usuarios/${id}` : '/api/usuarios', { metodo: id ? 'PUT' : 'POST', cuerpo: data });
      setEditando(null);
      cargarUsuarios();
    } catch (e) { toast(e.message || 'Error al guardar', 'error'); }
    setGuardando(false);
  }

  async function eliminar(u) {
    const si = await confirmar({ titulo: 'Confirmación', texto: '¿Seguro que deseas eliminar este usuario?', boton: 'Sí, continuar' });
    if (!si) return;
    try {
      await api(`/api/usuarios/${u.id}`, { metodo: 'DELETE' });
      Swal.fire('Eliminado', 'Se ha eliminado correctamente', 'success');
      cargarUsuarios();
    } catch (e) {
      if (e.estado) Swal.fire('Atención', e.message || 'No se pudo eliminar', 'warning');
      else Swal.fire('Error', 'Error de conexión', 'error');
    }
  }

  // ---------- Asistencia del personal ----------
  const [rango, setRango] = useState('hoy'); // 'hoy' | 'semana' | 'mes' | null (fechas escritas a mano)
  const [desde, setDesde] = useState(hoyTexto());
  const [hasta, setHasta] = useState(hoyTexto());
  const [personal, setPersonal] = useState([]); // trabajadores activos (con si la cámara los reconoce)
  const [datos, setDatos] = useState(null); // { resumen, filas } (null = cargando)
  const [falla, setFalla] = useState('');
  const [registro, setRegistro] = useState(null); // formulario de agregar/corregir abierto
  const [errorReg, setErrorReg] = useState('');
  const [guardandoReg, setGuardandoReg] = useState(false);

  const cargarVinculados = useCallback(async () => {
    try { setPersonal(await api('/api/personal/asistencias/vinculados')); } catch (e) { /* sin datos */ }
  }, []);
  const cargarAsistencia = useCallback(async () => {
    try {
      const d = await api(`/api/personal/asistencias?desde=${encodeURIComponent(desde)}&hasta=${encodeURIComponent(hasta)}`);
      setDatos(d);
      setFalla('');
    } catch (e) { setFalla(e.message || 'No se pudo cargar'); }
  }, [desde, hasta]);
  useEffect(() => { cargarAsistencia(); }, [cargarAsistencia]);
  useEffect(() => { cargarVinculados(); }, [cargarVinculados]);
  useTiempoReal(['personal'], () => { cargarAsistencia(); cargarVinculados(); });

  const elegirRango = (tipo) => {
    const h = hoyTexto();
    setHasta(h);
    setDesde(tipo === 'mes' ? h.slice(0, 8) + '01' : tipo === 'semana' ? menosDias(h, 6) : h);
    setRango(tipo);
  };

  const abrirAgregar = () => {
    setErrorReg('');
    setRegistro({ id: null, usuario_id: personal.length ? String(personal[0].id) : '', fecha: hoyTexto(), entrada: '', salida: '' });
  };
  const abrirCorregir = (f) => {
    setErrorReg('');
    setRegistro({ id: f.id, nombre: f.nombre, fecha: f.fecha, entrada: f.entrada || '', salida: f.salida || '' });
  };
  const ponerReg = (campo) => (ev) => setRegistro(r => ({ ...r, [campo]: ev.target.value }));

  async function guardarRegistro(ev) {
    ev.preventDefault();
    setGuardandoReg(true);
    setErrorReg('');
    try {
      if (registro.id) {
        await api(`/api/personal/asistencias/${registro.id}`, { metodo: 'PUT', cuerpo: { entrada: registro.entrada, salida: registro.salida || null } });
      } else {
        await api('/api/personal/asistencias', { metodo: 'POST', cuerpo: { usuario_id: Number(registro.usuario_id), fecha: registro.fecha, entrada: registro.entrada, salida: registro.salida || null } });
      }
      setRegistro(null);
      toast('Asistencia guardada');
      cargarAsistencia();
    } catch (e) { setErrorReg(e.message || 'No se pudo guardar'); }
    setGuardandoReg(false);
  }

  async function borrarRegistro(f) {
    const si = await confirmar({ titulo: '¿Eliminar este registro?', html: `${escaparHTML(f.nombre)} · ${fechaCorta(f.fecha)} ${escaparHTML(f.entrada)}`, boton: 'Eliminar', peligro: true });
    if (!si) return;
    try {
      await api(`/api/personal/asistencias/${f.id}`, { metodo: 'DELETE' });
      toast('Registro eliminado');
      cargarAsistencia();
    } catch (e) { error('No se pudo', e.message); }
  }

  const listos = personal.filter(u => u.vinculado);

  return (
    <Pagina titulo="Gestión de Usuarios" sesion={sesion} ir={ir}
      acciones={<button type="button" className="btn btn-gym fw-bold" onClick={() => abrir(null)}><i className="fas fa-plus me-2"></i> Nuevo Usuario</button>}>
      {/* Buscador */}
      <div className="mb-3">
        <div className="input-group" style={{ maxWidth: 400 }}>
          <span className="input-group-text"><i className="fas fa-search"></i></span>
          <input type="text" className="form-control" id="buscador-usuarios" placeholder="Buscar..." value={busqueda} onChange={e => setBusqueda(e.target.value)} />
        </div>
      </div>
      <div className="table-container">
        <table className="table table-hover align-middle">
          <thead className="table-active">
            <tr><th>Nombre</th><th>Correo</th><th>Perfil</th><th>DNI</th><th>Teléfono</th><th>Estado</th><th>Fecha Registro</th><th>Acciones</th></tr>
          </thead>
          <tbody id="tabla-usuarios">
            {usuarios === null ? <tr><td colSpan={6} className="text-center">Cargando usuarios...</td></tr>
              : !usuarios.length ? <tr><td colSpan={6} className="text-center">No hay usuarios</td></tr>
                : filtrados.map(item => (
                  <tr key={item.id}>
                    <td>{item.nombre}</td>
                    <td>{item.correo}</td>
                    <td>{item.perfil}</td>
                    <td>{item.dni || '-'}</td>
                    <td>{item.celular || '-'}</td>
                    <td><span className={`badge bg-${item.estado === 'Activo' ? 'success' : 'secondary'}`}>{item.estado}</span></td>
                    <td>{item.fecha_registro ? new Date(item.fecha_registro).toLocaleDateString() : 'N/A'}</td>
                    <td>
                      <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => abrir(item)}><i className="fas fa-edit"></i></button>{' '}
                      <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => eliminar(item)}><i className="fas fa-trash"></i></button>
                    </td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>

      {/* Asistencia del personal: entradas y salidas marcadas con la cámara */}
      <div className="card border-0 shadow-sm mt-4" id="ap-seccion">
        <div className="card-body">
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
            <div>
              <h5 className="fw-bold mb-0"><i className="fas fa-id-badge me-2 text-gf-pink"></i>Asistencia del personal</h5>
              <small className="text-muted">Cada trabajador activa "Marcar mi asistencia con la cámara" en <b>Mi perfil</b> (menú de su foto, arriba a la derecha) y la cámara de Asistencia Facial registra su entrada; la salida la marca cada uno con "Terminar mi turno" (o al cerrar sesión). Aquí puedes corregir, agregar o borrar registros.</small>
            </div>
            <div className="d-flex flex-wrap align-items-center gap-2">
              <div className="btn-group btn-group-sm" role="group" aria-label="Período">
                <button type="button" className={`btn btn-outline-secondary${rango === 'hoy' ? ' active' : ''}`} onClick={() => elegirRango('hoy')}>Hoy</button>
                <button type="button" className={`btn btn-outline-secondary${rango === 'semana' ? ' active' : ''}`} onClick={() => elegirRango('semana')}>7 días</button>
                <button type="button" className={`btn btn-outline-secondary${rango === 'mes' ? ' active' : ''}`} onClick={() => elegirRango('mes')}>Este mes</button>
              </div>
              <input type="date" className="form-control form-control-sm" id="ap-desde" aria-label="Desde" style={{ width: 'auto' }} value={desde} onChange={e => { setDesde(e.target.value); setRango(null); }} />
              <input type="date" className="form-control form-control-sm" id="ap-hasta" aria-label="Hasta" style={{ width: 'auto' }} value={hasta} onChange={e => { setHasta(e.target.value); setRango(null); }} />
              <button type="button" className="btn btn-sm btn-gym" id="ap-agregar" onClick={abrirAgregar}><i className="fas fa-plus me-1"></i>Agregar registro</button>
            </div>
          </div>

          <div id="ap-vinculados" className="mb-3">
            {personal.length ? (
              <>
                <div className="small text-muted mb-1">Con la cámara lista ({listos.length} de {personal.length}):</div>
                <div className="d-flex flex-wrap gap-2">
                  {personal.map(u => (
                    <span key={u.id} className={`badge rounded-pill ${u.vinculado ? 'text-bg-success' : 'text-bg-light border'} d-inline-flex align-items-center gap-1 py-1 pe-2`}
                      title={u.vinculado ? 'La cámara lo reconoce' : u.asistencia_facial ? 'Activó la opción pero su foto no sirve para reconocerlo' : 'No activó la opción en Mi perfil'}>
                      <Avatar u={u} clase="mini" />{u.nombre}{u.vinculado ? <> <i className="fas fa-check"></i></> : null}
                    </span>
                  ))}
                </div>
              </>
            ) : null}
          </div>

          <div id="ap-resumen" className="row g-2 mb-3">
            {datos && !falla ? datos.resumen.map(u => (
              <div key={u.usuario_id || u.id} className="col-sm-6 col-lg-4 col-xl-3">
                <div className="border rounded-3 p-2 d-flex align-items-center gap-2 h-100">
                  <Avatar u={u} />
                  <div className="small">
                    <div className="fw-bold">{u.nombre}</div>
                    <div className="text-muted">
                      {u.dias} día{u.dias === 1 ? '' : 's'} · {horas(u.minutos)}
                      {u.en_turno ? <> · <span className="text-success fw-semibold">en turno</span></> : null}
                      {u.sin_salida ? <> · <span className="text-warning" title="Entradas sin salida marcada (no suman horas)">{u.sin_salida} sin salida</span></> : null}
                    </div>
                  </div>
                </div>
              </div>
            )) : null}
          </div>

          <div className="table-container">
            <table className="table table-hover align-middle mb-0">
              <thead className="table-active"><tr><th>Trabajador</th><th>Fecha</th><th>Entrada</th><th>Salida</th><th>Tiempo</th><th className="text-end">Acciones</th></tr></thead>
              <tbody id="ap-tabla">
                {falla ? <tr><td colSpan={6} className="text-center text-danger">{falla}</td></tr>
                  : datos === null ? <tr><td colSpan={6} className="text-center text-muted">Cargando...</td></tr>
                    : !datos.filas.length ? <tr><td colSpan={6} className="text-center text-muted">Sin registros en este período</td></tr>
                      : datos.filas.map(f => (
                        <tr key={f.id}>
                          <td><div className="d-flex align-items-center gap-2"><Avatar u={f} clase="mini" /><span>{f.nombre}</span><small className="text-muted">{f.perfil}</small></div></td>
                          <td>{fechaCorta(f.fecha)}</td>
                          <td>{f.entrada}</td>
                          <td>{f.salida ? f.salida : <span className="text-muted">—</span>}</td>
                          <td>
                            {f.minutos !== null ? horas(Number(f.minutos))
                              : f.en_turno ? <span className="badge text-bg-success">En turno</span>
                                : <span className="badge text-bg-warning" title="Olvidó marcar su salida: corrígela con el lápiz">Sin salida</span>}
                            {/Manual|corregido/.test(f.metodo) ? <> <i className="fas fa-pen-nib text-muted ms-1" title="Registro agregado o corregido por un administrador"></i></> : null}
                          </td>
                          <td className="text-end text-nowrap">
                            <button type="button" className="btn btn-sm btn-outline-primary" title="Corregir horas" onClick={() => abrirCorregir(f)}><i className="fas fa-pen"></i></button>{' '}
                            <button type="button" className="btn btn-sm btn-outline-danger" title="Eliminar registro" onClick={() => borrarRegistro(f)}><i className="fas fa-trash"></i></button>
                          </td>
                        </tr>
                      ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Ventana: crear / editar usuario */}
      <Modal show={!!editando} onHide={() => setEditando(null)} id="modalUsuario">
        {editando ? (
          <form id="formUsuario" onSubmit={guardar}>
            <Modal.Header closeButton><Modal.Title className="fw-bold fs-5">{editando.id ? 'Editar Usuario' : 'Nuevo Usuario'}</Modal.Title></Modal.Header>
            <Modal.Body>
              <div className="mb-3">
                <CamposNombre nombres={editando.nombres} apellidos={editando.apellidos} alCambiarNombres={poner('nombres')} alCambiarApellidos={poner('apellidos')} />
              </div>
              <div className="row">
                <div className="col-md-6 mb-3"><Campo etiqueta="DNI" valor={editando.dni} alCambiar={poner('dni')} validar="dni" obligatorio clase="" /></div>
                <div className="col-md-6 mb-3"><Campo etiqueta="Celular" tipo="tel" valor={editando.celular} alCambiar={poner('celular')} validar="celular" placeholder="9XXXXXXXX" clase="" /></div>
              </div>
              <div className="mb-3"><Campo etiqueta="Correo Electrónico" tipo="email" valor={editando.correo} alCambiar={poner('correo')} validar="correo" obligatorio clase="" /></div>
              <div className="mb-3">
                <label className="form-label" htmlFor="password">Contraseña</label>
                <input type="password" className="form-control" id="password" value={editando.password} onChange={e => poner('password')(e.target.value)} />
                {editando.id ? <div id="pwd-help" className="form-text">Deja en blanco si no deseas cambiarla.</div> : null}
              </div>
              <Selector etiqueta="Perfil" valor={editando.perfil} alCambiar={poner('perfil')} required clase="mb-3"
                opciones={perfiles.some(p => p.nombre === editando.perfil) || !editando.perfil ? perfiles.map(p => p.nombre) : [editando.perfil, ...perfiles.map(p => p.nombre)]} />
              <Selector etiqueta="Estado" valor={editando.estado} alCambiar={poner('estado')} required opciones={['Activo', 'Inactivo']} clase="mb-3" />
            </Modal.Body>
            <Modal.Footer>
              <button type="button" className="btn btn-secondary" onClick={() => setEditando(null)}>Cancelar</button>
              <button type="submit" className="btn btn-gym text-white fw-bold" disabled={guardando}>Guardar Cambios</button>
            </Modal.Footer>
          </form>
        ) : null}
      </Modal>

      {/* Ventana: agregar registro / corregir horas de asistencia */}
      <Modal show={!!registro} onHide={() => setRegistro(null)} centered>
        {registro ? (
          <form onSubmit={guardarRegistro}>
            <Modal.Header closeButton><Modal.Title className="fw-bold fs-5">{registro.id ? `Corregir: ${registro.nombre}` : 'Agregar registro'}</Modal.Title></Modal.Header>
            <Modal.Body>
              {registro.id ? <p className="small text-muted mb-2">{fechaCorta(registro.fecha)}</p> : (
                <>
                  <div className="mb-2">
                    <label className="form-label small fw-semibold mb-1" htmlFor="ap-f-usuario">Trabajador</label>
                    <select className="form-select" id="ap-f-usuario" value={registro.usuario_id} onChange={ponerReg('usuario_id')}>
                      {personal.map(u => <option key={u.id} value={u.id}>{u.nombre} ({u.perfil})</option>)}
                    </select>
                  </div>
                  <div className="mb-2">
                    <label className="form-label small fw-semibold mb-1" htmlFor="ap-f-fecha">Fecha</label>
                    <input type="date" className="form-control" id="ap-f-fecha" value={registro.fecha} max={hoyTexto()} onChange={ponerReg('fecha')} />
                  </div>
                </>
              )}
              <div className="mb-2">
                <label className="form-label small fw-semibold mb-1" htmlFor="ap-f-entrada">Entrada</label>
                <input type="time" className="form-control" id="ap-f-entrada" value={registro.entrada} onChange={ponerReg('entrada')} />
              </div>
              <div className="mb-2">
                <label className="form-label small fw-semibold mb-1" htmlFor="ap-f-salida">Salida</label>
                <input type="time" className="form-control" id="ap-f-salida" value={registro.salida} onChange={ponerReg('salida')} />
                <div className="form-text">Déjala vacía si aún está en turno.</div>
              </div>
              {errorReg ? <div className="alert alert-danger py-2 small mb-0 mt-2">{errorReg}</div> : null}
            </Modal.Body>
            <Modal.Footer>
              <button type="button" className="btn btn-secondary" onClick={() => setRegistro(null)}>Cancelar</button>
              <button type="submit" className="btn btn-gym fw-bold" disabled={guardandoReg}>Guardar</button>
            </Modal.Footer>
          </form>
        ) : null}
      </Modal>
    </Pagina>
  );
}
