// =============================================
// GIRL FIT - Módulo Perfiles (qué módulos puede usar cada perfil del personal)
// =============================================
// Migrado de frontend/panel/js/perfiles.js (misma API y mismos mensajes).
// Permisos: perfiles -> perfil_opciones -> opciones. El perfil Admin no se puede eliminar ni cambiar sus accesos.
// Eliminar = borrado lógico en el servidor (el perfil se oculta, no se borra de la base).
import { useCallback, useEffect, useMemo, useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import Pagina from '../componentes/Pagina.jsx';
import { AccionesFila, Buscador, FilaVacia } from '../componentes/Ui.jsx';
import { api } from '../nucleo/api';
import { confirmar, escaparHTML, Swal, toast } from '../nucleo/avisos';
import { GRUPOS, pantallaDe } from '../nucleo/modulos'; // solo para leer las secciones del menú

const VACIO = { id: null, nombre: '', descripcion: '', estado: 'Activo' };
const VISIBLES = 2; // nombres de módulos que se ven en la tabla (en una sola línea); el resto va como "+N"

// Sección del menú a la que pertenece una opción (por su ruta o, si no, por su nombre)
function seccionDe(opc) {
  const ruta = pantallaDe(opc.ruta || '');
  const nombre = String(opc.nombre || '').trim().toLowerCase();
  for (const [titulo, , items] of GRUPOS) {
    if (items.some(([r, , texto]) => (ruta && r === ruta) || texto.toLowerCase() === nombre)) return titulo || 'General';
  }
  return 'Otros';
}

export default function Perfiles({ sesion, ir }) {
  const [perfiles, setPerfiles] = useState(null); // null = cargando
  const [opciones, setOpciones] = useState([]); // todas las opciones (módulos) del sistema
  const [busqueda, setBusqueda] = useState('');
  const [editando, setEditando] = useState(null); // datos básicos del perfil (null = cerrado)
  const [guardando, setGuardando] = useState(false);
  const [permisos, setPermisos] = useState(null); // { perfil, marcadas: [ids] } (null = cerrado)

  const cargar = useCallback(async () => {
    try {
      const data = await api('/api/perfiles');
      setPerfiles(data.filter(p => p.estado !== 'Eliminado'));
    } catch (e) { console.error(e); setPerfiles(l => l || []); }
  }, []);
  const cargarOpciones = useCallback(async () => {
    try { setOpciones(await api('/api/perfiles/opciones')); } catch (e) { console.error('Error cargando opciones', e); }
  }, []);
  useEffect(() => { cargar(); cargarOpciones(); }, [cargar, cargarOpciones]);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q || !perfiles) return perfiles;
    return perfiles.filter(p => [p.id, p.nombre, p.descripcion || '-', `${(p.opciones || []).length} Accesos`, ...(p.opciones || []).map(o => o.nombre)].join(' ').toLowerCase().includes(q));
  }, [perfiles, busqueda]);

  const poner = (campo) => (ev) => setEditando(e => ({ ...e, [campo]: ev.target.value }));

  async function guardar(ev) {
    ev.preventDefault();
    const { id, nombre, descripcion, estado } = editando;
    setGuardando(true);
    try {
      await api(id ? `/api/perfiles/${id}` : '/api/perfiles', { metodo: id ? 'PUT' : 'POST', cuerpo: { nombre, descripcion, estado } });
      setEditando(null);
      cargar();
      toast('Operación exitosa');
    } catch (e) { Swal.fire('Atención', e.message || 'Error al guardar', 'info'); }
    setGuardando(false);
  }

  async function eliminar(p) {
    const si = await confirmar({ titulo: '¿Eliminar este perfil?', html: `El perfil <b>${escaparHTML(p.nombre)}</b> dejará de verse. No se borra: queda oculto.`, boton: 'Sí, eliminar', peligro: true });
    if (!si) return;
    try {
      await api(`/api/perfiles/${p.id}`, { metodo: 'DELETE' });
      Swal.fire('Eliminado', 'Se ha eliminado correctamente', 'success');
      cargar();
    } catch (e) {
      if (e.estado) Swal.fire('Atención', e.message || 'No se pudo eliminar', 'warning');
      else Swal.fire('Error', 'Error de conexión', 'error');
    }
  }

  const abrirPermisos = (p) => setPermisos({ perfil: p, marcadas: (p.opciones || []).map(o => o.id) });
  const alternar = (id) => setPermisos(s => ({ ...s, marcadas: s.marcadas.includes(id) ? s.marcadas.filter(x => x !== id) : [...s.marcadas, id] }));

  async function guardarPermisos(ev) {
    ev.preventDefault();
    const { perfil, marcadas } = permisos;
    // Se mandan en el orden de la lista de opciones (como las leía el panel antiguo)
    const opcionesArray = opciones.filter(o => marcadas.includes(o.id)).map(o => o.id);
    try {
      const result = await api(`/api/perfiles/${perfil.id}`, { metodo: 'PUT', cuerpo: { nombre: perfil.nombre, descripcion: perfil.descripcion, estado: perfil.estado, opciones: opcionesArray } });
      if (result.success) {
        Swal.fire('Atención', 'Permisos guardados correctamente', 'success');
        setPermisos(null);
        cargar();
      } else Swal.fire('Atención', result.error || 'Error al guardar permisos', 'error');
    } catch (e) {
      if (e.estado) Swal.fire('Atención', e.message || 'Error al guardar permisos', 'error');
      else Swal.fire('Error', 'Hubo un error al guardar los permisos', 'error');
    }
  }

  const esAdmin = permisos && permisos.perfil.nombre === 'Admin';
  const OCULTA = 'd-none d-md-table-cell'; // columnas secundarias: se ocultan en celular
  // Casillas de permisos agrupadas por sección del menú (en el mismo orden del menú)
  const secciones = [];
  for (const opc of opciones) {
    const titulo = seccionDe(opc);
    let sec = secciones.find(x => x.titulo === titulo);
    if (!sec) { sec = { titulo, lista: [] }; secciones.push(sec); }
    sec.lista.push(opc);
  }
  const orden = [...GRUPOS.map(g => g[0] || 'General'), 'Otros'];
  secciones.sort((a, b) => orden.indexOf(a.titulo) - orden.indexOf(b.titulo));

  return (
    <Pagina titulo="Gestión de Perfiles" icono="fa-id-badge" sesion={sesion} ir={ir}
      ayuda="Un perfil es un rol del personal (por ejemplo Recepcionista) y define a qué módulos puede entrar."
      acciones={<button type="button" className="btn btn-gym fw-bold" onClick={() => setEditando({ ...VACIO })}><i className="fas fa-plus me-2"></i>Nuevo Perfil</button>}>
      <div className="mb-3">
        <Buscador id="buscador-perfiles" valor={busqueda} alCambiar={setBusqueda} placeholder="Buscar por nombre del perfil o módulo" />
      </div>
      <div className="table-container">
        <div className="table-responsive">
          <table className="table table-hover align-middle mb-0">
            <thead className="table-active">
              <tr><th className={OCULTA}>ID</th><th>Perfil</th><th className={OCULTA}>Descripción</th><th>Módulos a los que entra</th><th className="text-end">Acciones</th></tr>
            </thead>
            <tbody id="tabla-perfiles">
              {perfiles === null ? <tr><td colSpan={5} className="text-center">Cargando perfiles...</td></tr>
                : !perfiles.length ? <FilaVacia columnas={5} icono="fa-id-badge" texto="Aún no hay perfiles" accion={{ texto: 'Crear el primer perfil', icono: 'fa-plus', onClick: () => setEditando({ ...VACIO }) }} />
                  : !filtrados.length ? <FilaVacia columnas={5} icono="fa-search" texto="Ningún perfil coincide con tu búsqueda" />
                    : filtrados.map(item => {
                      const mods = item.opciones || [];
                      const resto = mods.slice(VISIBLES);
                      return (
                        <tr key={item.id}>
                          <td className={OCULTA}>{item.id}</td>
                          <td>{item.nombre}</td>
                          <td className={OCULTA}>{item.descripcion || '-'}</td>
                          <td>
                            {mods.length ? (
                              <div className="d-flex flex-nowrap gap-1">
                                {mods.slice(0, VISIBLES).map(o => <span key={o.id} className="badge text-bg-light border">{o.nombre}</span>)}
                                {resto.length ? <span className="badge text-bg-secondary" title={resto.map(o => o.nombre).join(', ')}>+{resto.length}</span> : null}
                              </div>
                            ) : <span className="text-muted small">Ninguno</span>}
                          </td>
                          <td className="text-end">
                            <AccionesFila
                              acciones={[
                                { texto: 'Permisos', icono: 'fa-key', clase: 'btn-outline-warning', onClick: () => abrirPermisos(item) },
                                { texto: 'Editar', icono: 'fa-edit', onClick: () => setEditando({ id: item.id, nombre: item.nombre, descripcion: item.descripcion || '', estado: item.estado }) }
                              ]}
                              menu={[{ texto: 'Eliminar', icono: 'fa-trash', peligro: true, oculto: item.nombre === 'Admin', onClick: () => eliminar(item) }]} />
                          </td>
                        </tr>
                      );
                    })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Ventana: crear / editar datos básicos del perfil */}
      <Modal show={!!editando} onHide={() => setEditando(null)} id="modalPerfil">
        {editando ? (
          <form id="formPerfil" onSubmit={guardar}>
            <Modal.Header closeButton><Modal.Title className="fw-bold fs-5">{editando.id ? 'Editar Perfil' : 'Nuevo Perfil'}</Modal.Title></Modal.Header>
            <Modal.Body>
              <div className="mb-3">
                <label className="form-label" htmlFor="nombrePerfil">Nombre del Perfil</label>
                <input type="text" className="form-control" id="nombrePerfil" placeholder="Ej: Recepcionista" required value={editando.nombre} onChange={poner('nombre')} />
              </div>
              <div className="mb-3">
                <label className="form-label" htmlFor="permisosPerfil">Permisos Descritos</label>
                <textarea className="form-control" id="permisosPerfil" rows={3} placeholder="Ej: Solo cobrar, Ver Dashboard" value={editando.descripcion} onChange={poner('descripcion')} />
              </div>
              <div className="mb-3">
                <label className="form-label" htmlFor="estadoPerfil">Estado</label>
                <select className="form-select" id="estadoPerfil" required value={editando.estado} onChange={poner('estado')}>
                  <option value="Activo">Activo</option>
                  <option value="Inactivo">Inactivo</option>
                </select>
              </div>
            </Modal.Body>
            <Modal.Footer>
              <button type="button" className="btn btn-secondary" onClick={() => setEditando(null)}>Cancelar</button>
              <button type="submit" className="btn btn-gym fw-bold" disabled={guardando}>Guardar Perfil</button>
            </Modal.Footer>
          </form>
        ) : null}
      </Modal>

      {/* Ventana: permisos (módulos a los que tendrá acceso el perfil) */}
      <Modal show={!!permisos} onHide={() => setPermisos(null)} size="lg" id="modalPermisos">
        {permisos ? (
          <form id="formPermisos" onSubmit={guardarPermisos}>
            <Modal.Header closeButton>
              <Modal.Title className="fw-bold fs-5"><i className="fas fa-key text-warning me-2"></i> Permisos: {permisos.perfil.nombre}</Modal.Title>
            </Modal.Header>
            <Modal.Body>
              <p className="text-muted mb-3">Selecciona a qué módulos tendrá acceso este perfil.</p>
              <div className="p-3 rounded" style={{ background: '#f8f9fa', border: '1px solid #ddd' }} id="modulos-container-permisos">
                {opciones.length === 0 ? <div className="text-center text-muted"><small>No hay opciones disponibles</small></div>
                  : secciones.map(sec => (
                    <div key={sec.titulo} className="mb-3">
                      <div className="small fw-bold text-uppercase text-muted border-bottom pb-1 mb-2">{sec.titulo}</div>
                      <div className="row">
                        {sec.lista.map(opc => (
                          <div className="col-12 col-sm-6 mb-2" key={opc.id}>
                            <div className="form-check">
                              <input className="form-check-input chk-modulo" type="checkbox" id={`chk-opc-${opc.id}`} value={opc.id}
                                checked={permisos.marcadas.includes(opc.id)} disabled={esAdmin} onChange={() => alternar(opc.id)} />
                              <label className="form-check-label" htmlFor={`chk-opc-${opc.id}`}>
                                <i className={`${opc.icono} me-1`}></i> {opc.nombre}
                              </label>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
              </div>
            </Modal.Body>
            <Modal.Footer>
              <button type="button" className="btn btn-secondary" onClick={() => setPermisos(null)}>Cancelar</button>
              <button type="submit" className="btn btn-gym fw-bold" disabled={esAdmin}>{esAdmin ? 'Bloqueado' : 'Guardar Permisos'}</button>
            </Modal.Footer>
          </form>
        ) : null}
      </Modal>
    </Pagina>
  );
}
