// =============================================
// GIRL FIT - Módulo Perfiles (qué módulos puede usar cada perfil del personal)
// =============================================
// Migrado de frontend/panel/js/perfiles.js (misma API y mismos mensajes).
// Permisos: perfiles -> perfil_opciones -> opciones. El perfil Admin no se puede eliminar ni cambiar sus accesos.
// Eliminar = borrado lógico en el servidor (el perfil se oculta, no se borra de la base).
// Diseño del prototipo ("Personal" → Perfiles): perfiles a la izquierda y el elegido a la derecha con su nombre,
// descripción y los módulos a los que entra, agrupados como en el menú. Un solo botón guarda todo.
import { useCallback, useEffect, useRef, useState } from 'react';
import Pagina from '../componentes/Pagina.jsx';
import { Buscador, Estado } from '../componentes/Ui.jsx';
import { api } from '../nucleo/api';
import { confirmar, escaparHTML, Swal, toast } from '../nucleo/avisos';
import { GRUPOS, pantallaDe } from '../nucleo/modulos'; // solo para leer las secciones del menú
import './Usuarios.css';

const VACIO = { id: null, nombre: '', descripcion: '', estado: 'Activo', opciones: [] };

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
  const [editando, setEditando] = useState(null); // perfil abierto a la derecha: { id, nombre, descripcion, estado, opciones: [ids] }
  const [guardando, setGuardando] = useState(false);
  const base = useRef(''); // cómo estaba al abrirlo (para avisar si hay cambios sin guardar)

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

  const formDe = (p) => (p ? { id: p.id, nombre: p.nombre, descripcion: p.descripcion || '', estado: p.estado, opciones: (p.opciones || []).map(o => o.id) } : { ...VACIO });
  const abrir = (p) => { const f = formDe(p); base.current = JSON.stringify(f); setEditando(f); };
  // Al cargar se abre el primero; si el abierto ya no está (otro lo eliminó), también
  useEffect(() => {
    if (!perfiles) return;
    if (!editando || (editando.id && !perfiles.some(p => p.id === editando.id))) { if (perfiles.length) abrir(perfiles[0]); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [perfiles]);
  const sucio = !!editando && JSON.stringify(editando) !== base.current;
  const elegir = async (p) => {
    if (editando && editando.id === p.id) return;
    if (sucio && !(await confirmar({ titulo: 'Cambios sin guardar', texto: 'Si sigues, se pierden los cambios que no guardaste.', boton: 'Seguir sin guardar' }))) return;
    abrir(p);
  };
  const nuevo = async () => {
    if (sucio && !(await confirmar({ titulo: 'Cambios sin guardar', texto: 'Si sigues, se pierden los cambios que no guardaste.', boton: 'Seguir sin guardar' }))) return;
    abrir(null);
  };

  const filtrados = (perfiles || []).filter(p => {
    const q = busqueda.trim().toLowerCase();
    return !q || [p.nombre, p.descripcion || '', ...(p.opciones || []).map(o => o.nombre)].join(' ').toLowerCase().includes(q);
  });

  const poner = (campo) => (ev) => setEditando(e => ({ ...e, [campo]: ev.target.value }));
  const alternar = (id) => setEditando(e => ({ ...e, opciones: e.opciones.includes(id) ? e.opciones.filter(x => x !== id) : [...e.opciones, id] }));

  async function guardar(ev) {
    ev.preventDefault();
    const { id, nombre, descripcion, estado } = editando;
    // Se mandan en el orden de la lista de opciones (como las leía el panel antiguo). El Admin no cambia sus accesos.
    const cuerpo = { nombre, descripcion, estado };
    if (!esAdmin) cuerpo.opciones = opciones.filter(o => editando.opciones.includes(o.id)).map(o => o.id);
    setGuardando(true);
    try {
      const r = await api(id ? `/api/perfiles/${id}` : '/api/perfiles', { metodo: id ? 'PUT' : 'POST', cuerpo });
      if (r && r.success === false) throw new Error(r.error || 'Error al guardar');
      base.current = JSON.stringify(editando);
      toast(id ? 'Perfil y permisos guardados' : 'Perfil creado');
      await cargar();
      if (!id) setEditando(null); // se abre el primero; el nuevo queda en la lista
    } catch (e) { Swal.fire('Atención', e.message || 'Error al guardar', 'info'); }
    setGuardando(false);
  }

  async function eliminar() {
    const p = editando;
    const si = await confirmar({ titulo: '¿Eliminar este perfil?', html: `El perfil <b>${escaparHTML(p.nombre)}</b> dejará de verse.`, boton: 'Sí, eliminar', peligro: true });
    if (!si) return;
    try {
      await api(`/api/perfiles/${p.id}`, { metodo: 'DELETE' });
      toast('Perfil eliminado');
      setEditando(null);
      cargar();
    } catch (e) {
      if (e.estado) Swal.fire('Atención', e.message || 'No se pudo eliminar', 'warning');
      else Swal.fire('Error', 'Error de conexión', 'error');
    }
  }

  const esAdmin = !!editando && editando.nombre === 'Admin' && !!editando.id;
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
    <Pagina titulo="Perfiles" icono="fa-id-badge" sesion={sesion} ir={ir}>
      <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
        <span className="small text-muted flex-grow-1">Un perfil es un rol del personal (por ejemplo Recepcionista) y define a qué módulos puede entrar.</span>
        <Buscador id="buscador-perfiles" valor={busqueda} alCambiar={setBusqueda} placeholder="Buscar por perfil o módulo" ancho={300} />
        <button type="button" className="btn btn-gym fw-bold" onClick={nuevo}><i className="fas fa-plus-circle me-2"></i>Nuevo Perfil</button>
      </div>
      <div className="pf-layout">
        <div className="pf-lista" id="tabla-perfiles">
          {perfiles === null ? [0, 1, 2].map(i => <span key={i} className="gf-hueso" style={{ height: 90, borderRadius: 18 }}></span>)
            : !filtrados.length ? <div className="usu-vacio">{perfiles.length ? 'Ningún perfil coincide con tu búsqueda.' : 'Aún no hay perfiles.'}</div>
              : filtrados.map(p => {
                const n = (p.opciones || []).length;
                return (
                  <button type="button" key={p.id} className={`pf-item${editando && editando.id === p.id ? ' elegido' : ''}`} onClick={() => elegir(p)}>
                    <div className="d-flex align-items-center gap-2"><span className="pf-item-nombre">{p.nombre}</span><Estado tipo={p.estado === 'Activo' ? 'ok' : 'neutro'}>{p.estado}</Estado></div>
                    {p.descripcion ? <span className="pf-item-desc">{p.descripcion}</span> : null}
                    <span className="pf-item-meta">{p.nombre === 'Admin' ? 'Entra a todo' : `${n} ${n === 1 ? 'módulo' : 'módulos'}`}</span>
                  </button>
                );
              })}
        </div>

        {editando ? (
          <form className="pf-editor" id="formPerfil" onSubmit={guardar}>
            <div className="d-flex align-items-center gap-2">
              <span className="fw-bold fs-5 flex-grow-1">{editando.id ? `Perfil: ${editando.nombre || ''}` : 'Nuevo Perfil'}</span>
              {editando.id && !esAdmin ? <button type="button" className="btn btn-link text-danger fw-bold p-0" onClick={eliminar}><i className="fas fa-trash-alt me-1"></i>Eliminar</button> : null}
            </div>
            <div className="row g-2">
              <div className="col-md-6">
                <label className="form-label" htmlFor="nombrePerfil">Nombre del perfil</label>
                <input type="text" className="form-control" id="nombrePerfil" placeholder="Ej: Recepcionista" required maxLength={60} value={editando.nombre} onChange={poner('nombre')} disabled={esAdmin} />
              </div>
              <div className="col-md-6">
                <label className="form-label" htmlFor="permisosPerfil">Permisos descritos</label>
                <input type="text" className="form-control" id="permisosPerfil" placeholder="Ej: Solo cobrar, ver Dashboard" maxLength={255} value={editando.descripcion} onChange={poner('descripcion')} />
              </div>
            </div>
            <div>
              <span className="fw-bold d-block">Módulos a los que entra</span>
              <span className="small text-muted">{esAdmin ? 'El perfil Admin entra a todo: sus accesos no se cambian.' : 'Selecciona a qué módulos tendrá acceso este perfil.'}</span>
            </div>
            <div id="modulos-container-permisos">
              {opciones.length === 0 ? <div className="text-center text-muted small">No hay opciones disponibles</div>
                : secciones.map(sec => (
                  <div key={sec.titulo} className="mb-2">
                    <div className="pf-seccion">{sec.titulo}</div>
                    <div className="pf-modulos">
                      {sec.lista.map(opc => {
                        const on = esAdmin || editando.opciones.includes(opc.id);
                        return (
                          <label key={opc.id} className={`pf-modulo${on ? ' on' : ''}${esAdmin ? ' bloqueado' : ''}`} htmlFor={`chk-opc-${opc.id}`}>
                            <input className="chk-modulo" type="checkbox" id={`chk-opc-${opc.id}`} value={opc.id} checked={on} disabled={esAdmin} onChange={() => alternar(opc.id)} />
                            <i className={opc.icono}></i>{opc.nombre}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
            </div>
            <div className="d-flex flex-wrap align-items-center gap-2">
              {!esAdmin ? (
                <button type="button" className="usu-boton" id="estadoPerfil" onClick={() => setEditando(e => ({ ...e, estado: e.estado === 'Activo' ? 'Inactivo' : 'Activo' }))}>
                  {editando.estado === 'Activo' ? 'Desactivar perfil' : 'Activar perfil'}
                </button>
              ) : null}
              {editando.estado !== 'Activo' ? <Estado tipo="neutro">Inactivo: nadie con este perfil puede entrar</Estado> : null}
              <span className="flex-grow-1"></span>
              {sucio ? <button type="button" className="btn btn-secondary" onClick={() => { const p = (perfiles || []).find(x => x.id === editando.id); if (p) abrir(p); else setEditando(null); }}>Descartar</button> : null}
              <button type="submit" className="btn btn-gym fw-bold" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar perfil'}</button>
            </div>
          </form>
        ) : null}
      </div>
    </Pagina>
  );
}
