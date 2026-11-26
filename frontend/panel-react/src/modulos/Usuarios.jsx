// =============================================
// GIRL FIT - Módulo Usuarios (personal del gimnasio) + Asistencia del personal
// =============================================
// Migrado de frontend/panel/js/usuarios.js y frontend/panel/js/asistenciaPersonal.js (misma API y mismos mensajes).
//   - Usuarios: nombres y apellidos en dos campos, DNI, celular, correo, contraseña, perfil y estado.
//   - Asistencia del personal: entradas y salidas que marca cada trabajador, y quién está en turno (tiempo real, área 'personal').
//   - Huella para marcar el turno en recepción (con su autorización) y contrato en planta 100% (entrena gratis).
// Eliminar = borrado lógico en el servidor (el usuario se oculta, no se borra de la base).
// Diseño del prototipo ("Personal"): va en la sección "Personal y permisos" junto a Perfiles. El personal en tarjetas
// (perfil, huella, planta, en turno) y el formulario en un panel lateral; los turnos en su pestaña.
import { useCallback, useEffect, useMemo, useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import Offcanvas from 'react-bootstrap/Offcanvas';
import Pagina from '../componentes/Pagina.jsx';
import { Campo } from '../componentes/Campos.jsx';
import { Interruptor } from '../componentes/SeccionWeb.jsx';
import { CamposNombre } from '../componentes/Varios.jsx';
import { AccionesFila, Buscador, Estado, FilaVacia, NombrePersona, FilasCargando, nombrePropio } from '../componentes/Ui.jsx';
import { api } from '../nucleo/api';
import { confirmar, error, escaparHTML, Swal, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { dividirNombre, hoyTexto, unirNombre, cargo } from '../nucleo/util';
import './Usuarios.css';
import { ControlesPagina, usePaginaLocal } from '../componentes/Paginado.jsx';
import { rangoFecha } from '../nucleo/fechas';
import { registrarHuella, mensajeErrorHuella } from '../nucleo/huella';

const VACIO = { id: null, nombres: '', apellidos: '', dni: '', celular: '', correo: '', password: '', perfil: '', genero: 'Femenino', estado: 'Activo', contrato_planta: false };

// Cómo se marcó cada registro del personal
const COMO = {
  Huella: { icono: 'fa-fingerprint', texto: 'Huella' },
  Manual: { icono: 'fa-hand-pointer', texto: 'Manual', titulo: 'Lo marcó desde Mi perfil (sin huella)' },
  Agregado: { icono: 'fa-pen-nib', texto: 'Agregado', titulo: 'Lo agregó un administrador' }
};
function Como({ metodo }) {
  const corregido = / \(corregido\)$/.test(metodo || '');
  const c = COMO[String(metodo || '').replace(/ \(corregido\)$/, '')] || { icono: 'fa-question', texto: metodo || '—' };
  return (
    <span className="text-nowrap small" title={corregido ? 'Un administrador corrigió las horas' : c.titulo}>
      <i className={`fas ${c.icono} me-1 text-muted`}></i>{c.texto}{corregido ? <i className="fas fa-pen-nib text-muted ms-1"></i> : null}
    </span>
  );
}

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
  const [pestana, setPestana] = useState('personal'); // personal | asistencia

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
    setEditando({ id: u.id, nombre: u.nombre, huellas: Number(u.huellas) || 0, nombres: partes.nombres, apellidos: partes.apellidos, dni: u.dni || '', celular: u.celular || '', correo: u.correo || '', password: '', perfil: u.perfil, genero: u.genero || 'Femenino', estado: u.estado, contrato_planta: !!u.contrato_planta });
  };
  const poner = (campo) => (valor) => setEditando(e => ({ ...e, [campo]: valor }));

  async function guardar(ev) {
    ev.preventDefault();
    const { id, nombres, apellidos, correo, perfil, genero, dni, celular, estado, password, contrato_planta } = editando;
    const data = { nombre: unirNombre(nombres, apellidos), correo, perfil, genero, dni, celular, estado, contrato_planta: !!contrato_planta };
    if (!/^[a-zA-ZáéíóúÁÉÍÓÚñÑ\s]+$/.test(data.nombre)) {
      toast('El nombre solo puede contener letras y espacios', 'error');
      return;
    }
    if (password) data.password = password;
    setGuardando(true);
    try {
      await api(id ? `/api/usuarios/${id}` : '/api/usuarios', { metodo: id ? 'PUT' : 'POST', cuerpo: data });
      setEditando(null);
      toast('Usuario guardado');
      cargarUsuarios();
    } catch (e) { toast(e.message || 'Error al guardar', 'error'); }
    setGuardando(false);
  }

  async function eliminar(u) {
    const si = await confirmar({ titulo: '¿Desactivar este usuario?', html: `<b>${escaparHTML(u.nombre)}</b> ya no podrá entrar al sistema.`, boton: 'Sí, desactivar', peligro: true });
    if (!si) return;
    try {
      await api(`/api/usuarios/${u.id}`, { metodo: 'DELETE' });
      Swal.fire('Desactivado', 'El usuario quedó oculto y ya no puede entrar', 'success');
      cargarUsuarios();
    } catch (e) {
      if (e.estado) Swal.fire('Atención', e.message || 'No se pudo eliminar', 'warning');
      else Swal.fire('Error', 'Error de conexión', 'error');
    }
  }

  // Huella para marcar su turno: es un dato biométrico, la trabajadora tiene que autorizarlo
  async function pedirHuella(u) {
    const r = await Swal.fire({
      title: `Huella de ${u.nombre}`, icon: 'info',
      html: 'Con su huella marcará su turno en recepción (Asistencias → Marcar con huella). El lector guarda la huella; el sistema solo guarda una llave.',
      input: 'checkbox', inputValue: 0, inputPlaceholder: 'Ella autoriza el uso de su huella para marcar su asistencia',
      inputValidator: (v) => (v ? undefined : 'Necesitas su autorización'),
      showCancelButton: true, confirmButtonText: '<i class="fas fa-fingerprint me-1"></i> Leer huella', cancelButtonText: 'Cancelar'
    });
    if (!r.isConfirmed) return;
    try {
      Swal.fire({ title: 'Coloca el dedo', text: 'Esperando al lector biométrico...', icon: 'info', showConfirmButton: false, allowOutsideClick: false });
      await registrarHuella(`/api/usuarios/${u.id}/huella`, { autoriza: true });
      Swal.fire('Huella registrada', 'Ya puede marcar su turno con la huella.', 'success');
      setEditando(e => (e && e.id === u.id ? { ...e, huellas: 1 } : e));
      cargarUsuarios();
    } catch (e) {
      Swal.fire('No se registró la huella', e.estado ? (e.message || 'No se pudo registrar la huella') : mensajeErrorHuella(e), 'warning');
    }
  }
  async function quitarHuella(u) {
    const si = await confirmar({ titulo: '¿Quitar su huella?', html: `<b>${escaparHTML(u.nombre)}</b> marcará su turno a mano desde Mi perfil hasta que se registre otra.`, boton: 'Quitar huella', peligro: true });
    if (!si) return;
    try {
      await api(`/api/usuarios/${u.id}/huella`, { metodo: 'DELETE' });
      toast('Huella quitada');
      setEditando(e => (e && e.id === u.id ? { ...e, huellas: 0 } : e));
      cargarUsuarios();
    } catch (e) { error('No se pudo', e.message); }
  }

  // ---------- Asistencia del personal ----------
  const [rango, setRango] = useState('hoy'); // 'hoy' | 'semana' | 'mes' | null (fechas escritas a mano)
  const [desde, setDesde] = useState(hoyTexto());
  const [hasta, setHasta] = useState(hoyTexto());
  const [personal, setPersonal] = useState([]); // trabajadores activos (con quién está en turno ahora)
  const [datos, setDatos] = useState(null); // { resumen, filas } (null = cargando)
  const [falla, setFalla] = useState('');
  const [registro, setRegistro] = useState(null); // formulario de agregar/corregir abierto
  const [errorReg, setErrorReg] = useState('');
  const [guardandoReg, setGuardandoReg] = useState(false);

  const cargarVinculados = useCallback(async () => {
    try { setPersonal(await api('/api/personal/asistencias/en-turno')); } catch (e) { /* sin datos */ }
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
    const si = await confirmar({ titulo: '¿Eliminar este registro?', html: `${escaparHTML(f.nombre)} · ${fechaCorta(f.fecha)} ${escaparHTML(f.entrada)}<br>Dejará de verse en la lista y no sumará horas.`, boton: 'Eliminar', peligro: true });
    if (!si) return;
    try {
      await api(`/api/personal/asistencias/${f.id}`, { metodo: 'DELETE' });
      toast('Registro eliminado');
      cargarAsistencia();
    } catch (e) { error('No se pudo', e.message); }
  }

  const enTurno = personal.filter(u => u.en_turno);

  const PESTANAS = [['personal', 'fa-users', 'Personal'], ['asistencia', 'fa-clock', 'Turnos']];
  const turnoDe = (id) => personal.find(x => Number(x.id) === Number(id));
  const iniciales = (n) => String(n || '').trim().split(/\s+/).slice(0, 2).map(x => x[0] || '').join('').toUpperCase();

  const pagUsuarios = usePaginaLocal(filtrados);
  const pagTurnos = usePaginaLocal(datos ? datos.filas : null);
  return (
    <Pagina titulo="Personal" icono="fa-users" sesion={sesion} ir={ir}>
      <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
        <div className="usu-seg" role="tablist">
          {PESTANAS.map(([id, icono, texto]) => (
            <button key={id} type="button" role="tab" aria-selected={pestana === id} className={pestana === id ? 'activo' : ''} onClick={() => setPestana(id)}>
              <i className={`fas ${icono}`}></i>{texto}{id === 'asistencia' && enTurno.length ? <span className="usu-n">{enTurno.length}</span> : null}
            </button>
          ))}
        </div>
        <span className="flex-grow-1"></span>
        {pestana === 'personal' ? <div className="usu-buscar"><Buscador id="buscador-usuarios" valor={busqueda} alCambiar={setBusqueda} placeholder="Buscar por nombre, correo, perfil o DNI" ancho={340} /></div> : null}
        {pestana === 'personal'
          ? <button type="button" className="btn btn-gym fw-bold" onClick={() => abrir(null)}><i className="fas fa-plus-circle me-2"></i>Nuevo Usuario</button>
          : <button type="button" className="btn btn-gym fw-bold" id="ap-agregar" onClick={abrirAgregar}><i className="fas fa-plus-circle me-2"></i>Agregar registro</button>}
      </div>

      {/* ---------- Personal ---------- */}
      <div hidden={pestana !== 'personal'}>
        <div className="usu-grilla" id="tabla-usuarios">
          {usuarios === null ? [0, 1, 2].map(i => <span key={i} className="gf-hueso" style={{ height: 170, borderRadius: 20 }}></span>)
            : !usuarios.length ? <div className="usu-vacio"><i className="fas fa-users"></i>Aún no hay usuarios.<button type="button" className="btn btn-link" onClick={() => abrir(null)}>Agregar el primer usuario</button></div>
              : !filtrados.length ? <div className="usu-vacio"><i className="fas fa-search"></i>Nadie coincide con tu búsqueda. Prueba con otro nombre, correo o DNI.</div>
                : pagUsuarios.filas.map(item => {
                  const turno = turnoDe(item.id);
                  const conHuella = !!Number(item.huellas);
                  return (
                    <div key={item.id} className={`usu-tarjeta${item.estado === 'Activo' ? '' : ' inactivo'}`}>
                      <div className="d-flex align-items-center gap-3">
                        <div className="position-relative flex-none">
                          <span className="usu-avatar">{turno && turno.tiene_foto ? <img src={`/api/mi-perfil/foto/${item.id}?v=${turno.foto_version}`} alt="" /> : iniciales(item.nombre)}</span>
                          {turno && turno.en_turno ? <span className="usu-en-turno" title={`En turno desde las ${turno.desde}`}></span> : null}
                        </div>
                        <div className="flex-grow-1" style={{ minWidth: 0 }}>
                          <span className="usu-nombre">{nombrePropio(item.nombre)}</span>
                          <span className="usu-correo">{item.correo}</span>
                        </div>
                      </div>
                      <div className="d-flex flex-wrap gap-1">
                        <span className="usu-chip perfil"><i className="far fa-id-card"></i>{cargo(item.perfil, item.genero)}</span>
                        <span className={`usu-chip usu-huella ${conHuella ? 'si' : 'no'}`} title={conHuella ? 'Marca su turno con la huella' : 'Marca su turno a mano desde Mi perfil'}><i className="fas fa-fingerprint"></i>{conHuella ? 'Con huella' : 'Sin huella'}</span>
                        {item.contrato_planta ? <span className="usu-chip info" title="Contrato en planta 100%: entrena gratis fuera de su turno">Planta</span> : null}
                        {item.dni ? <span className="usu-chip">DNI {item.dni}</span> : null}
                      </div>
                      <div className="usu-pie">
                        <Estado tipo={item.estado === 'Activo' ? 'ok' : 'neutro'}>{item.estado}</Estado>
                        <span className="flex-grow-1 small text-muted">{turno && turno.en_turno ? `En turno desde las ${turno.desde}` : item.celular || ''}</span>
                        <AccionesFila
                          acciones={[{ texto: 'Editar', icono: 'fa-edit', onClick: () => abrir(item) }]}
                          menu={[
                            conHuella ? { texto: 'Quitar huella', icono: 'fa-fingerprint', onClick: () => quitarHuella(item) }
                              : { texto: 'Registrar huella', icono: 'fa-fingerprint', onClick: () => pedirHuella(item) },
                            { texto: 'Desactivar', icono: 'fa-user-slash', peligro: true, onClick: () => eliminar(item) }]} />
                      </div>
                    </div>
                  );
                })}
        </div>
        <ControlesPagina lista={pagUsuarios} />
      </div>

      {/* ---------- Asistencia del personal ---------- */}
      <div hidden={pestana !== 'asistencia'} id="ap-seccion">
        <div className="usu-tarjeta-plana mb-3">
          <div className="d-flex flex-wrap align-items-center gap-2">
            <div className="btn-group" role="group" aria-label="Período">
              <button type="button" className={`btn btn-outline-secondary${rango === 'hoy' ? ' active' : ''}`} onClick={() => elegirRango('hoy')}>Hoy</button>
              <button type="button" className={`btn btn-outline-secondary${rango === 'semana' ? ' active' : ''}`} onClick={() => elegirRango('semana')}>7 días</button>
              <button type="button" className={`btn btn-outline-secondary${rango === 'mes' ? ' active' : ''}`} onClick={() => elegirRango('mes')}>Este mes</button>
            </div>
            <input type="date" {...rangoFecha('filtro')} className="form-control" id="ap-desde" aria-label="Desde" style={{ width: 'auto' }} value={desde} onChange={e => { setDesde(e.target.value); setRango(null); }} />
            <input type="date" {...rangoFecha('filtro')} className="form-control" id="ap-hasta" aria-label="Hasta" style={{ width: 'auto' }} value={hasta} onChange={e => { setHasta(e.target.value); setRango(null); }} />
          </div>
        </div>

        <div id="ap-en-turno" className="mb-3">
          {personal.length ? (
            <>
              <div className="small text-muted mb-1">En turno ahora ({enTurno.length} de {personal.length}):</div>
              <div className="d-flex flex-wrap gap-2">
                {personal.map(u => (
                  <span key={u.id} className={`badge rounded-pill ${u.en_turno ? 'text-bg-success' : 'text-bg-light border'} d-inline-flex align-items-center gap-1 py-1 pe-2`}
                    title={u.en_turno ? `En turno desde las ${u.desde}` : 'Sin turno abierto'}>
                    <Avatar u={u} clase="mini" />{u.nombre}{u.en_turno ? <> · {u.desde}</> : null}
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

        <div className="usu-tarjeta-plana">
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead className="table-active"><tr><th>Trabajador</th><th>Fecha</th><th>Entrada</th><th>Salida</th><th>Tiempo</th><th className="d-none d-md-table-cell">Cómo</th><th className="text-end">Acciones</th></tr></thead>
              <tbody id="ap-tabla">
                {falla ? <tr><td colSpan={7} className="text-center text-danger">{falla}</td></tr>
                  : datos === null ? <FilasCargando columnas={7} />
                    : !datos.filas.length ? <FilaVacia columnas={7} icono="fa-clock" texto="Sin registros en este período" detalle="Cuando alguien marque su turno aparecerá aquí." accion={{ texto: 'Agregar registro', icono: 'fa-plus', onClick: abrirAgregar }} />
                      : pagTurnos.filas.map(f => (
                        <tr key={f.id}>
                          <td><div className="d-flex align-items-center gap-2"><Avatar u={f} clase="mini" /><NombrePersona nombre={f.nombre} /><small className="text-muted d-none d-md-inline">{cargo(f.perfil, f.genero)}</small></div></td>
                          <td>{fechaCorta(f.fecha)}</td>
                          <td>{f.entrada}</td>
                          <td>{f.tipo !== 'Entrenamiento' && f.salida ? f.salida : <span className="text-muted">—</span>}</td>
                          <td>
                            {f.tipo === 'Entrenamiento' ? <span title="Contrato en planta: entrenó gratis. No suma horas trabajadas."><Estado tipo="neutro" icono="fa-dumbbell">Entrenó</Estado></span>
                              : f.minutos !== null ? horas(Number(f.minutos))
                                : f.en_turno ? <Estado tipo="ok">En turno</Estado>
                                  : <span title="Olvidó marcar su salida: corrígela con el botón Corregir"><Estado tipo="aviso">Sin salida</Estado></span>}
                          </td>
                          <td className="d-none d-md-table-cell"><Como metodo={f.metodo} /></td>
                          <td className="text-end">
                            <AccionesFila
                              acciones={f.tipo === 'Entrenamiento' ? [] : [{ texto: 'Corregir', icono: 'fa-pen', titulo: 'Corregir horas', onClick: () => abrirCorregir(f) }]}
                              menu={[{ texto: 'Eliminar registro', icono: 'fa-trash', peligro: true, onClick: () => borrarRegistro(f) }]} />
                          </td>
                        </tr>
                      ))}
              </tbody>
            </table>
          </div>
          <ControlesPagina lista={pagTurnos} />
        </div>
      </div>

      {/* Panel lateral: crear / editar usuario (prototipo) */}
      <Offcanvas show={!!editando} onHide={() => setEditando(null)} placement="end" className="usu-panel" id="modalUsuario">
        {editando ? (
          <form id="formUsuario" onSubmit={guardar} className="d-flex flex-column h-100">
            <Offcanvas.Header closeButton><Offcanvas.Title as="h5" className="fw-bold">{editando.id ? 'Editar Usuario' : 'Nuevo Usuario'}</Offcanvas.Title></Offcanvas.Header>
            <Offcanvas.Body className="d-flex flex-column gap-3">
              <CamposNombre nombres={editando.nombres} apellidos={editando.apellidos} alCambiarNombres={poner('nombres')} alCambiarApellidos={poner('apellidos')} />
              <div className="row g-2">
                <div className="col-6"><Campo etiqueta="DNI" valor={editando.dni} alCambiar={poner('dni')} validar="dni" obligatorio clase="" /></div>
                <div className="col-6"><Campo etiqueta="Celular" tipo="tel" valor={editando.celular} alCambiar={poner('celular')} validar="celular" placeholder="9XXXXXXXX" clase="" /></div>
              </div>
              <Campo etiqueta="Correo Electrónico" tipo="email" valor={editando.correo} alCambiar={poner('correo')} validar="correo" obligatorio clase="" />
              <div>
                <label className="form-label" htmlFor="password">Contraseña</label>
                <input type="password" className="form-control" id="password" value={editando.password} onChange={e => poner('password')(e.target.value)} autoComplete="new-password" />
                {editando.id ? <div id="pwd-help" className="form-text">Deja en blanco si no deseas cambiarla.</div> : null}
              </div>
              <div>
                <span className="form-label d-block">Género</span>
                <div className="d-flex flex-wrap gap-2" role="radiogroup" aria-label="Género" id="u-genero">
                  {[['Femenino', 'Mujer'], ['Masculino', 'Hombre']].map(([v, t]) => (
                    <button key={v} type="button" role="radio" aria-checked={editando.genero === v} className={`usu-opcion${editando.genero === v ? ' activo' : ''}`} onClick={() => poner('genero')(v)}>{t}</button>
                  ))}
                </div>
                <small className="text-muted">Para decir "Entrenador" o "Entrenadora" en el panel y en la app de las clientas.</small>
              </div>
              <div>
                <span className="form-label d-block">Perfil</span>
                <div className="d-flex flex-wrap gap-2" role="radiogroup" aria-label="Perfil">
                  {(perfiles.some(p => p.nombre === editando.perfil) || !editando.perfil ? perfiles.map(p => p.nombre) : [editando.perfil, ...perfiles.map(p => p.nombre)]).map(n => (
                    <button key={n} type="button" role="radio" aria-checked={editando.perfil === n} className={`usu-opcion${editando.perfil === n ? ' activo' : ''}`} onClick={() => poner('perfil')(n)}>{cargo(n, editando.genero)}</button>
                  ))}
                </div>
              </div>
              {editando.id ? (
                <div className="usu-huella-caja">
                  <i className="fas fa-fingerprint"></i>
                  <div className="flex-grow-1"><b className="d-block">Huella</b><span className="small text-muted">{editando.huellas ? 'Registrada: marca su turno en recepción con el dedo.' : 'Sin registrar: marca su turno a mano desde Mi perfil.'}</span></div>
                  <button type="button" className="usu-boton" onClick={() => (editando.huellas ? quitarHuella(editando) : pedirHuella(editando))}>{editando.huellas ? 'Quitar' : 'Registrar'}</button>
                </div>
              ) : null}
              <div className="form-check">
                <input className="form-check-input" type="checkbox" id="u-planta" checked={!!editando.contrato_planta} onChange={e => poner('contrato_planta')(e.target.checked)} />
                <label className="form-check-label fw-bold" htmlFor="u-planta">Contrato en planta 100%</label>
                <div className="form-text">Entrena gratis, siempre fuera de su turno.</div>
              </div>
              <label className="d-flex align-items-center gap-2 fw-bold mb-0">
                <span className="flex-grow-1">Activo <span className="fw-normal small text-muted d-block">Si lo desactivas, no puede entrar al sistema.</span></span>
                <Interruptor activo={editando.estado === 'Activo'} alCambiar={(v) => poner('estado')(v ? 'Activo' : 'Inactivo')} etiqueta="Activo" />
              </label>
            </Offcanvas.Body>
            <div className="usu-panel-pie">
              <button type="button" className="btn btn-secondary" onClick={() => setEditando(null)}>Cancelar</button>
              <button type="submit" className="btn btn-gym fw-bold flex-grow-1" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar Cambios'}</button>
            </div>
          </form>
        ) : null}
      </Offcanvas>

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
                      {personal.map(u => <option key={u.id} value={u.id}>{u.nombre} ({cargo(u.perfil, u.genero)})</option>)}
                    </select>
                  </div>
                  <div className="mb-2">
                    <label className="form-label small fw-semibold mb-1" htmlFor="ap-f-fecha">Fecha</label>
                    <input type="date" {...rangoFecha('filtro')} className="form-control" id="ap-f-fecha" value={registro.fecha} max={hoyTexto()} onChange={ponerReg('fecha')} />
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
