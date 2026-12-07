// Piezas comunes de la sección Página web (Carrusel, Espacios, Sedes y Entrenadoras), según el prototipo:
//   - ListaWeb: la lista de la izquierda (miniatura, título, detalle, subir/bajar e interruptor "Visible en la web")
//     con el botón punteado para agregar.
//   - EditorWeb: la tarjeta de edición debajo de la lista (se guarda con su botón; no hay borrador).
//   - VistaPrevia: a la derecha, cómo se ve en la web (computadora o celular).
// Visible en la web = estado Activo; oculto = Inactivo (lo mismo que antes, con otro control).
import { useEffect, useRef, useState } from 'react';
import { BotonesGuardar } from './Ui.jsx';
import { advertencia, confirmar, toast } from '../nucleo/avisos';
import { api } from '../nucleo/api';
import './SeccionWeb.css';

import { marca } from '../nucleo/marca';
export function Interruptor({ activo, alCambiar, etiqueta = 'Visible en la web', deshabilitado = false }) {
  return (
    <label className="gf-interruptor" title={etiqueta}>
      <input type="checkbox" checked={activo} disabled={deshabilitado} onChange={(e) => alCambiar(e.target.checked)} aria-label={etiqueta} />
      <span className="gf-interruptor-pista"></span>
    </label>
  );
}

// items: [{ id, titulo, detalle, foto, icono, numero, visible }]
// forma: 'ancha' (carrusel), 'cuadrada' o 'redonda' (entrenadoras)
export function ListaWeb({ id, titulo, ayuda, items, cargando, falla, vacio, elegido, alElegir, alMover, alVisible, textoAgregar, alAgregar, forma = 'cuadrada', ocupado }) {
  return (
    <div className="gf-web-tarjeta gf-web-lista" id={id}>
      <div className="gf-web-lista-cab"><span className="gf-web-titulo">{titulo}</span>{ayuda ? <span className="gf-web-ayuda">{ayuda}</span> : null}</div>
      {falla ? <div className="text-danger text-center py-3">{falla}</div>
        : cargando ? [0, 1, 2].map(i => <span key={i} className="gf-hueso" style={{ height: 62, borderRadius: 14 }}></span>)
          : !items.length ? <div className="gf-web-vacio">{vacio}</div>
            : items.map((it, i) => (
              <div key={it.id} className={`gf-web-item${elegido === it.id ? ' elegido' : ''}${it.visible ? '' : ' oculto'}`} data-id={it.id}>
                <button type="button" className="gf-web-item-abrir" onClick={() => alElegir(it.id)}>
                  <span className={`gf-web-mini ${forma}`}>
                    {it.foto ? <img src={it.foto} alt="" /> : it.icono ? <i className={it.icono}></i> : it.numero !== undefined ? it.numero : <i className="fas fa-image"></i>}
                  </span>
                  <span className="gf-web-item-texto">
                    <span className="gf-web-item-titulo">{it.titulo}</span>
                    <span className="gf-web-item-detalle">{it.detalle}</span>
                  </span>
                </button>
                <button type="button" className="gf-web-flecha" aria-label="Subir" title="Subir" disabled={i === 0 || ocupado} onClick={() => alMover(it.id, -1)}><i className="fas fa-chevron-up"></i></button>
                <button type="button" className="gf-web-flecha" aria-label="Bajar" title="Bajar" disabled={i === items.length - 1 || ocupado} onClick={() => alMover(it.id, 1)}><i className="fas fa-chevron-down"></i></button>
                <Interruptor activo={it.visible} deshabilitado={ocupado} alCambiar={(v) => alVisible(it.id, v)} />
              </div>
            ))}
      <button type="button" className="gf-web-agregar" onClick={alAgregar}><i className="fas fa-plus-circle"></i>{textoAgregar}</button>
    </div>
  );
}

export function EditorWeb({ id, titulo, alGuardar, alCancelar, alEliminar, guardando, deshabilitado, children }) {
  return (
    <form className="gf-web-tarjeta gf-web-editor" id={id} onSubmit={alGuardar}>
      <div className="d-flex align-items-center gap-2">
        <span className="gf-web-titulo flex-grow-1">{titulo}</span>
        {alEliminar ? <button type="button" className="gf-web-eliminar" onClick={alEliminar}><i className="fas fa-trash-alt"></i>Eliminar</button> : null}
      </div>
      {children}
      <div className="d-flex justify-content-end gap-2 pt-1">
        <BotonesGuardar alCancelar={alCancelar} guardando={guardando} deshabilitado={deshabilitado} />
      </div>
    </form>
  );
}

// Vista previa con la barra de la web arriba. children(movil) dibuja la sección.
// versionLogo: al cambiar el logo, la imagen se vuelve a pedir (sin ella el navegador muestra el anterior guardado)
export function VistaPrevia({ children, versionLogo }) {
  const [movil, setMovil] = useState(false);
  return (
    <aside className="gf-web-previa">
      <div className="d-flex align-items-center gap-2">
        <span className="gf-web-previa-titulo">Vista previa</span>
        <div className="gf-web-dispositivos" role="group" aria-label="Ver como">
          <button type="button" className={movil ? '' : 'activo'} aria-label="Vista de computadora" title="Computadora" onClick={() => setMovil(false)}><i className="fas fa-desktop"></i></button>
          <button type="button" className={movil ? 'activo' : ''} aria-label="Vista de celular" title="Celular" onClick={() => setMovil(true)}><i className="fas fa-mobile-alt"></i></button>
        </div>
      </div>
      <div className={`gf-web-marco${movil ? ' movil' : ''}`}>
        <div className="gf-web-barra">
          <img src={`/img/logo.png${versionLogo ? `?v=${versionLogo}` : ''}`} alt={marca()} />
          <span className="flex-grow-1"></span>
          {!movil ? <span className="gf-web-barra-enlaces"><span>Espacios</span><span>Membresías</span><span>Locales</span><span>Tienda</span></span> : null}
          <span className="gf-web-barra-boton">Inscríbete</span>
        </div>
        {children(movil)}
      </div>
    </aside>
  );
}

// Cambia de lugar un elemento y numera toda la lista (1, 2, 3...). Devuelve la lista nueva y las que cambian de número.
export function reordenar(lista, id, paso) {
  const i = lista.findIndex(x => x.id === id);
  const j = i + paso;
  if (i < 0 || j < 0 || j >= lista.length) return null;
  const nueva = [...lista];
  nueva.splice(j, 0, nueva.splice(i, 1)[0]);
  const cambian = nueva.map((x, k) => ({ x, orden: k + 1 })).filter(({ x, orden }) => Number(x.orden) !== orden);
  return { nueva: nueva.map((x, k) => ({ ...x, orden: k + 1 })), cambian };
}

// Subir/bajar y "Visible en la web" de las listas de la sección (Sedes, Espacios, Entrenadoras, Carrusel): iguales en
// los cuatro módulos, solo cambia la dirección del servidor. oculto: "Oculta" u "Oculto" para el aviso.
//   const { mover, cambiarVisible } = accionesLista({ url: '/api/sedes', lista, setLista, cuerpoDe, editando, ed, cargar, setOcupado });
export function accionesLista({ url, lista, setLista, cuerpoDe, editando, ed, cargar, setOcupado, oculto = 'Oculta' }) {
  async function mover(id, paso) {
    const r = reordenar(lista, id, paso);
    if (!r) return;
    setOcupado(true);
    setLista(r.nueva);
    try {
      for (const { x, orden } of r.cambian) await api(`${url}/${x.id}`, { metodo: 'PUT', cuerpo: cuerpoDe(x, { orden }) });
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
      await api(`${url}/${id}`, { metodo: 'PUT', cuerpo: cuerpoDe(x, { estado }) });
      if (editando && editando.id === id) ed.setEditando(f => ({ ...f, estado }));
      toast(visible ? 'Se verá en la web' : `${oculto}: ya no se ve en la web`);
    } catch (e) { advertencia('No se pudo cambiar', e.message); }
    setOcupado(false);
    cargar();
  }
  return { mover, cambiarVisible };
}

// Elemento abierto en el editor. Al cargar se abre el primero; elegir otro con cambios sin guardar pregunta antes.
//   aFormulario(item) -> datos del formulario; vacio() -> formulario nuevo; alAbrir(item|null) -> reiniciar lo propio
//   del módulo (fotos, encuadre). otrosCambios: cambios que el módulo guarda aparte (una foto nueva).
export function useEdicionWeb({ lista, aFormulario, vacio, alAbrir, otrosCambios = false }) {
  const [editando, setEditando] = useState(null);
  const base = useRef('');
  const pendiente = useRef(null); // tras guardar: id que se vuelve a abrir ('nuevo' = el último creado)
  const abrir = (item) => {
    const f = item ? aFormulario(item) : vacio();
    base.current = JSON.stringify(f);
    setEditando(f);
    if (alAbrir) alAbrir(item || null);
  };
  useEffect(() => {
    if (!lista) return;
    if (pendiente.current) {
      const p = pendiente.current;
      pendiente.current = null;
      const it = p === 'nuevo' ? lista.reduce((a, b) => (a && Number(a.id) > Number(b.id) ? a : b), null) : lista.find(x => x.id === p);
      if (it) { abrir(it); return; }
    }
    if (editando === null || (editando.id && !lista.some(x => x.id === editando.id))) {
      if (lista.length) abrir(lista[0]); else if (editando !== null && editando.id) setEditando(null);
    }
    // Solo cuando llega la lista
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lista]);
  const sucio = !!editando && (JSON.stringify(editando) !== base.current || otrosCambios);
  const seguir = async () => !sucio || confirmar({ titulo: 'Cambios sin guardar', texto: 'Si sigues, se pierden los cambios que no guardaste.', boton: 'Seguir sin guardar' });
  return {
    editando, setEditando, sucio,
    poner: (campo) => (valor) => setEditando(f => ({ ...f, [campo]: valor })),
    elegir: async (id) => { if (editando && editando.id === id) return; if (await seguir()) abrir(lista.find(x => x.id === id)); },
    agregar: async () => { if (await seguir()) abrir(null); },
    cancelar: () => { const it = editando && editando.id && lista && lista.find(x => x.id === editando.id); if (it) abrir(it); else if (lista && lista.length) abrir(lista[0]); else setEditando(null); },
    // Llamar después de guardar, antes de recargar la lista
    guardado: (id) => { pendiente.current = id || 'nuevo'; base.current = JSON.stringify(editando); },
    abrir
  };
}
