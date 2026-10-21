// =============================================
// GIRL FIT - Módulo Perfiles (qué módulos puede usar cada perfil del personal)
// =============================================
// Migrado de frontend/panel/js/perfiles.js (misma API y mismos mensajes).
// Permisos: perfiles -> perfil_opciones -> opciones. El perfil Admin no se puede eliminar ni cambiar sus accesos.
// Eliminar = borrado lógico en el servidor (el perfil se oculta, no se borra de la base).
import { useCallback, useEffect, useMemo, useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import Pagina from '../componentes/Pagina.jsx';
import { api } from '../nucleo/api';
import { confirmar, Swal, toast } from '../nucleo/avisos';

const VACIO = { id: null, nombre: '', descripcion: '', estado: 'Activo' };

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
    return perfiles.filter(p => [p.id, p.nombre, p.descripcion || '-', `${(p.opciones || []).length} Accesos`].join(' ').toLowerCase().includes(q));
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
    const si = await confirmar({ titulo: 'Confirmación', texto: '¿Seguro que deseas eliminar este perfil?', boton: 'Sí, continuar' });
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

  return (
    <Pagina titulo="Gestión de Perfiles" sesion={sesion} ir={ir}
      acciones={<button type="button" className="btn btn-gym fw-bold" onClick={() => setEditando({ ...VACIO })}><i className="fas fa-plus me-2"></i> Nuevo Perfil</button>}>
      <div className="mb-3">
        <div className="input-group" style={{ maxWidth: 400 }}>
          <span className="input-group-text"><i className="fas fa-search"></i></span>
          <input type="text" className="form-control" id="buscador-perfiles" placeholder="Buscar..." value={busqueda} onChange={e => setBusqueda(e.target.value)} />
        </div>
      </div>
      <div className="table-container">
        <table className="table table-hover align-middle">
          <thead className="table-active">
            <tr><th>ID</th><th>Nombre del Perfil</th><th>Descripción</th><th>Permisos Asignados</th><th>Acciones</th></tr>
          </thead>
          <tbody id="tabla-perfiles">
            {perfiles === null ? <tr><td colSpan={5} className="text-center">Cargando perfiles...</td></tr>
              : !perfiles.length ? <tr><td colSpan={5} className="text-center">No hay perfiles</td></tr>
                : filtrados.map(item => (
                  <tr key={item.id}>
                    <td>{item.id}</td>
                    <td>{item.nombre}</td>
                    <td>{item.descripcion || '-'}</td>
                    <td><span className="badge bg-info">{item.opciones && item.opciones.length ? item.opciones.length : 0} Accesos</span></td>
                    <td>
                      <button type="button" className="btn btn-sm btn-outline-warning" title="Permisos" onClick={() => abrirPermisos(item)}><i className="fas fa-key"></i></button>{' '}
                      <button type="button" className="btn btn-sm btn-outline-primary" title="Editar" onClick={() => setEditando({ id: item.id, nombre: item.nombre, descripcion: item.descripcion || '', estado: item.estado })}><i className="fas fa-edit"></i></button>{' '}
                      {item.nombre === 'Admin'
                        ? <button type="button" className="btn btn-sm btn-outline-secondary" title="El perfil Admin no puede eliminarse" disabled><i className="fas fa-lock"></i></button>
                        : <button type="button" className="btn btn-sm btn-outline-danger" title="Eliminar" onClick={() => eliminar(item)}><i className="fas fa-trash"></i></button>}
                    </td>
                  </tr>
                ))}
          </tbody>
        </table>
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
              <button type="submit" className="btn btn-gym text-white fw-bold" disabled={guardando}>Guardar Perfil</button>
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
              <div className="row p-3 rounded" style={{ background: '#f8f9fa', border: '1px solid #ddd' }} id="modulos-container-permisos">
                {opciones.length === 0 ? <div className="col-12 text-center text-muted"><small>No hay opciones disponibles</small></div>
                  : opciones.map(opc => (
                    <div className="col-6 mb-2" key={opc.id}>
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
            </Modal.Body>
            <Modal.Footer>
              <button type="button" className="btn btn-secondary" onClick={() => setPermisos(null)}>Cancelar</button>
              <button type="submit" className="btn btn-gym text-white fw-bold" disabled={esAdmin}>{esAdmin ? 'Bloqueado' : 'Guardar Permisos'}</button>
            </Modal.Footer>
          </form>
        ) : null}
      </Modal>
    </Pagina>
  );
}
