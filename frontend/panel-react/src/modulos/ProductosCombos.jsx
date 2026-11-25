// =============================================
// GIRL FIT - Productos → Combos con descuento
// =============================================
// Pedido del docente: "creatina + guantes = total - oferta". Un combo junta productos (con su cantidad) y un
// descuento en soles. Si el carrito trae esos productos, el descuento sale solo en la web, la app y el carrito de
// Productos (una vez por cada combo completo). Pausar lo deja de aplicar; Eliminar lo oculta (borrado lógico).
import { useCallback, useEffect, useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import { Campo, CampoNumero } from '../componentes/Campos.jsx';
import { AccionesFila, BotonesGuardar, Estado, EstadoVacio, TarjetasCargando } from '../componentes/Ui.jsx';
import { api, fecha, soles } from '../nucleo/api';
import { confirmar, error, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { hoyTexto } from '../nucleo/util';

const VACIO = { nombre: '', productos: [{ id: '', cantidad: '1' }, { id: '', cantidad: '1' }], descuento: '', vigente_hasta: '', activo: true };
const centimos = (n) => Math.round(Number(n || 0) * 100);

export default function ProductosCombos({ productos, alContar }) {
  const [combos, setCombos] = useState(null);
  const [falla, setFalla] = useState('');
  const [editando, setEditando] = useState(null); // { id?, ...VACIO }
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    try { const l = await api('/api/combos'); setCombos(l); setFalla(''); if (alContar) alContar(l.length); } catch (e) { setFalla(e.message || 'No se pudieron cargar los combos'); }
  }, [alContar]);
  useEffect(() => { cargar(); }, [cargar]);
  useTiempoReal(['productos'], cargar);

  const activos = (productos || []).filter(p => p.estado === 'Activo');
  const precioDe = (id) => { const p = activos.find(x => String(x.id) === String(id)); return p ? Number(p.precio) : 0; }; // precio normal: el combo no se suma a las ofertas
  const normal = editando ? editando.productos.reduce((t, p) => t + centimos(precioDe(p.id)) * (Number(p.cantidad) || 0), 0) / 100 : 0;
  const conDescuento = Math.max(0, Math.round((normal - Number(editando ? editando.descuento || 0 : 0)) * 100) / 100);

  function abrir(c) {
    setEditando(c ? { id: c.id, nombre: c.nombre, productos: c.productos.map(p => ({ id: String(p.id), cantidad: String(p.cantidad) })), descuento: String(c.descuento), vigente_hasta: c.vigente_hasta || '', activo: c.estado === 'Activo' }
      : { ...VACIO, productos: VACIO.productos.map(p => ({ ...p })) });
  }
  const poner = (campo) => (v) => setEditando(e => ({ ...e, [campo]: v }));
  const ponerProducto = (i, campo, v) => setEditando(e => ({ ...e, productos: e.productos.map((p, j) => (j === i ? { ...p, [campo]: v } : p)) }));

  async function guardar(ev) {
    ev.preventDefault();
    const lista = editando.productos.filter(p => p.id);
    if (lista.length < 1 || lista.reduce((t, p) => t + (Number(p.cantidad) || 0), 0) < 2) return toast('Elige al menos 2 unidades (dos productos, o 2 del mismo)', 'warning');
    if (!(Number(editando.descuento) > 0)) return toast('Escribe el descuento del combo', 'warning');
    if (Number(editando.descuento) >= normal) return toast(`El descuento debe ser menor que ${soles(normal)}`, 'warning');
    setGuardando(true);
    try {
      const cuerpo = { nombre: editando.nombre, productos: lista.map(p => ({ id: Number(p.id), cantidad: Number(p.cantidad) || 1 })), descuento: editando.descuento,
        vigente_hasta: editando.vigente_hasta || null, estado: editando.activo ? 'Activo' : 'Inactivo' };
      await api(editando.id ? `/api/combos/${editando.id}` : '/api/combos', { metodo: editando.id ? 'PUT' : 'POST', cuerpo });
      toast(editando.id ? 'Combo actualizado' : 'Combo creado: ya se aplica en el carrito');
      setEditando(null);
      cargar();
    } catch (e) { error('No se guardó', e.message || 'Intenta de nuevo'); }
    setGuardando(false);
  }
  async function cambiarEstado(c) {
    const estado = c.estado === 'Activo' ? 'Inactivo' : 'Activo';
    try { await api(`/api/combos/${c.id}/estado`, { metodo: 'PATCH', cuerpo: { estado } }); toast(estado === 'Activo' ? 'Combo activado' : 'Combo pausado'); cargar(); } catch (e) { error('No se pudo', e.message); }
  }
  async function eliminar(c) {
    const si = await confirmar({ icono: 'warning', titulo: 'Eliminar combo', texto: `"${c.nombre}" dejará de aplicarse y desaparecerá de la lista. Las ventas pasadas no cambian.`, boton: 'Sí, eliminar' });
    if (!si) return;
    try { await api(`/api/combos/${c.id}`, { metodo: 'DELETE' }); toast('Combo eliminado'); cargar(); } catch (e) { error('No se pudo', e.message); }
  }

  return (
    <div id="combos-vista">
      <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
        <p className="small text-muted mb-0 flex-grow-1">Si el carrito trae todos los productos de un combo, el descuento sale solo en la web, la app y aquí en Vender productos (una vez por cada combo completo). No se suma a las ofertas ni al precio de socia: se cobra lo más barato.</p>
        <button type="button" className="btn btn-gym fw-bold" id="btn-nuevo-combo" onClick={() => abrir(null)}><i className="fas fa-plus me-2"></i>Nuevo combo</button>
      </div>
      {falla ? <div className="text-danger py-3">{falla}</div>
        : combos === null ? <div className="prod-grilla"><TarjetasCargando cantidad={3} /></div>
          : !combos.length ? <EstadoVacio icono="fa-layer-group" texto="Aún no hay combos" detalle='Por ejemplo: "Creatina + guantes" con S/ 15 de descuento.' accion={{ texto: 'Nuevo combo', icono: 'fa-plus', onClick: () => abrir(null) }} />
            : (
              <div className="combos-grilla" id="tabla-combos">
                {combos.map(c => (
                  <article key={c.id} className={`combo-tarjeta${c.estado !== 'Activo' || c.vencido ? ' apagado' : ''}`} data-combo={c.id}>
                    <div className="d-flex align-items-start gap-2">
                      <b className="flex-grow-1">{c.nombre}</b>
                      {c.estado !== 'Activo' ? <Estado tipo="neutro">Pausado</Estado> : c.vencido ? <Estado tipo="error">Venció</Estado> : !c.completo ? <Estado tipo="aviso">Un producto está pausado</Estado> : <Estado tipo="ok">Activo</Estado>}
                    </div>
                    <ul className="combo-productos">{c.productos.map(p => <li key={p.id}>{p.cantidad} × {p.nombre} <span className="text-muted">({soles(p.base)})</span></li>)}</ul>
                    <div className="combo-precio"><s className="text-muted">{soles(c.precio_normal)}</s> <b>{soles(c.precio_combo)}</b> <span className="combo-ahorro">ahorra {soles(c.descuento)}</span></div>
                    {c.ahorro < c.descuento ? <div className="small text-warning-emphasis">{c.ahorro > 0 ? `Con las ofertas de hoy, el combo ahorra ${soles(c.ahorro)}` : 'Hoy las ofertas de sus productos ya salen más baratas: el combo no se aplica'}</div> : null}
                    <div className="small text-muted">{c.vigente_hasta ? `Válido hasta el ${fecha(c.vigente_hasta)}` : 'Sin fecha de fin'}</div>
                    <AccionesFila acciones={[{ texto: 'Editar', icono: 'fa-pen', onClick: () => abrir(c) }]}
                      menu={[{ texto: c.estado === 'Activo' ? 'Pausar' : 'Activar', icono: c.estado === 'Activo' ? 'fa-pause' : 'fa-play', onClick: () => cambiarEstado(c) },
                        { separador: true }, { texto: 'Eliminar', icono: 'fa-trash', peligro: true, onClick: () => eliminar(c) }]} />
                  </article>
                ))}
              </div>
            )}

      <Modal show={!!editando} onHide={() => setEditando(null)} centered>
        {editando ? (
          <form onSubmit={guardar} noValidate>
            <Modal.Header closeButton><Modal.Title as="h5">{editando.id ? 'Editar combo' : 'Nuevo combo'}</Modal.Title></Modal.Header>
            <Modal.Body>
              <Campo etiqueta="Nombre del combo" id="combo_nombre" valor={editando.nombre} alCambiar={poner('nombre')} obligatorio maxLength={100} placeholder="Ej.: Combo Fuerza (creatina + guantes)" />
              <label className="form-label mt-2">Productos</label>
              {editando.productos.map((p, i) => (
                <div key={i} className="d-flex gap-2 mb-2">
                  <select className="form-select" aria-label={`Producto ${i + 1}`} data-combo-producto={i} value={p.id} onChange={e => ponerProducto(i, 'id', e.target.value)}>
                    <option value="">— Elegir producto —</option>
                    {activos.map(x => <option key={x.id} value={x.id} disabled={editando.productos.some((o, j) => j !== i && String(o.id) === String(x.id))}>{x.nombre} · {soles(x.precio)}</option>)}
                  </select>
                  <input className="form-control" style={{ width: 80 }} inputMode="numeric" aria-label={`Cantidad del producto ${i + 1}`} value={p.cantidad} onChange={e => ponerProducto(i, 'cantidad', e.target.value.replace(/\D/g, '').slice(0, 2))} />
                  <button type="button" className="btn btn-outline-danger" aria-label="Quitar" disabled={editando.productos.length <= 1} onClick={() => setEditando(e => ({ ...e, productos: e.productos.filter((_, j) => j !== i) }))}><i className="fas fa-times"></i></button>
                </div>
              ))}
              {editando.productos.length < 6 ? <button type="button" className="btn btn-link btn-sm p-0 mb-3" onClick={() => setEditando(e => ({ ...e, productos: [...e.productos, { id: '', cantidad: '1' }] }))}><i className="fas fa-plus me-1"></i>Agregar otro producto</button> : null}
              <div className="row g-2">
                <div className="col-6"><CampoNumero etiqueta="Descuento (S/)" id="combo_descuento" valor={editando.descuento} alCambiar={poner('descuento')} decimales={2} min={0} obligatorio /></div>
                <div className="col-6"><Campo etiqueta="Válido hasta (opcional)" id="combo_hasta" tipo="date" min={hoyTexto()} valor={editando.vigente_hasta} alCambiar={poner('vigente_hasta')} /></div>
              </div>
              <div className="alert alert-light border py-2 small mb-2" id="combo_resumen">
                Precio de los productos: <b>{soles(normal)}</b> · con el combo: <b style={{ color: 'var(--gf-pink)' }}>{soles(conDescuento)}</b>
              </div>
              <div className="form-check">
                <input className="form-check-input" type="checkbox" id="combo_activo" checked={editando.activo} onChange={e => poner('activo')(e.target.checked)} />
                <label className="form-check-label" htmlFor="combo_activo">Activo (se aplica en el carrito)</label>
              </div>
            </Modal.Body>
            <Modal.Footer><BotonesGuardar alCancelar={() => setEditando(null)} guardando={guardando} /></Modal.Footer>
          </form>
        ) : null}
      </Modal>
    </div>
  );
}
