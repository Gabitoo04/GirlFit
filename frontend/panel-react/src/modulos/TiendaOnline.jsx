// =============================================
// GIRL FIT - Tienda online (pedidos de la página web y la app)
// =============================================
// Pedido del docente: una parte del panel solo para la tienda online. Tres pestañas:
//   - Por recoger: pedidos que la clienta recoge en recepción (se entregan aquí, verificando su DNI).
//   - Delivery: los que van a domicilio y aún no llegan (se manejan en el módulo Delivery: aquí solo se ven).
//   - Todos los pedidos: los del período (recojo o delivery, pagados en línea o al recibir) con su resumen.
// Tiempo real: áreas 'cuentas', 'productos', 'pedidos' y 'delivery'.
import { useCallback, useEffect, useState } from 'react';
import Pagina from '../componentes/Pagina.jsx';
import { AccionesFila, Buscador, Estado, FiltrosRapidos, NombrePersona } from '../componentes/Ui.jsx';
import { ControlesPagina, usePaginaLocal, usePaginado } from '../componentes/Paginado.jsx';
import { api, fecha as fechaCorta, soles } from '../nucleo/api';
import { confirmar, error, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { hoyTexto } from '../nucleo/util';
import { rangoFecha } from '../nucleo/fechas';
import './TiendaOnline.css';

const menos = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return hoyTexto(d); };
const PERIODOS = { hoy: ['Hoy', () => [hoyTexto(), hoyTexto()]], semana: ['7 días', () => [menos(6), hoyTexto()]], mes: ['Este mes', () => [hoyTexto().slice(0, 8) + '01', hoyTexto()]] };
const fechaHora = (t) => new Date(t).toLocaleString('es-PE', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
const ETAPA = { 'Por recoger': ['aviso', 'Por recoger'], 'Por enviar': ['aviso', 'Por enviar'], 'En camino': ['neutro', 'En camino'], 'Entregado': ['ok', 'Entregado'] };

function EstadoPedido({ p }) {
  if (p.estado_pago === 'Cancelado') return <Estado tipo="error">Anulado</Estado>;
  const [tipo, texto] = ETAPA[p.entrega] || ['neutro', p.entrega];
  return <Estado tipo={tipo}>{texto}</Estado>;
}
function Pago({ p }) {
  if (p.estado_pago === 'Cancelado') return <span className="text-muted">{p.anulado_motivo || 'Anulado'}</span>;
  if (p.contraentrega && p.estado_pago === 'Pendiente') return <span className="text-danger fw-bold">Paga al recibir</span>;
  if (p.contraentrega) return <span>Pagó al recibir · {p.metodo_detalle || p.metodo_pago}</span>;
  return <span>En línea · {p.metodo_pago}</span>;
}

export default function TiendaOnline({ sesion, ir }) {
  const [pestana, setPestana] = useState('recoger');
  const [pendientes, setPendientes] = useState(null); // /api/ventas/pedidos-web: sin entregar y entregados en 7 días
  const [falla, setFalla] = useState('');
  const [periodo, setPeriodo] = useState('semana');
  const [desde, setDesde] = useState(menos(6));
  const [hasta, setHasta] = useState(hoyTexto());
  const [tipo, setTipo] = useState('');
  const [pago, setPago] = useState('');
  const todos = usePaginado('/api/ventas/online', { extra: { desde, hasta, ...(tipo ? { tipo } : {}), ...(pago ? { pago } : {}) } });

  const cargar = useCallback(async () => {
    try { setPendientes(await api('/api/ventas/pedidos-web')); setFalla(''); } catch (e) { setFalla(e.message || 'No se pudieron cargar los pedidos'); }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);
  const recargarTodos = todos.recargar;
  useTiempoReal(['cuentas', 'productos', 'pedidos', 'delivery'], () => { cargar(); recargarTodos(); });

  const recojo = (pendientes || []).filter(p => p.tipo_entrega === 'Recojo');
  const porRecoger = recojo.filter(p => p.entrega === 'Por recoger');
  const recogidos = recojo.filter(p => p.entrega === 'Entregado').sort((a, b) => String(b.entregado_en).localeCompare(String(a.entregado_en)));
  const delivery = (pendientes || []).filter(p => p.tipo_entrega === 'Delivery' && p.entrega !== 'Entregado');
  const pagRecoger = usePaginaLocal([...porRecoger, ...recogidos]);
  const pagDelivery = usePaginaLocal(delivery);
  const atrasados = porRecoger.filter(p => p.dias >= 7).length;

  async function entregar(p) {
    const si = await confirmar({ icono: 'question', titulo: 'Entregar pedido', texto: `¿Verificaste el DNI de ${p.cliente} y le entregaste los productos?`, boton: 'Sí, entregado' });
    if (!si) return;
    try {
      await api(`/api/ventas/${Number(p.id)}/entregar`, { metodo: 'POST', cuerpo: {} });
      toast('Pedido entregado');
      cargar();
    } catch (e) { error('No se pudo entregar', e.message || 'Intenta de nuevo'); }
  }
  function elegirPeriodo(id) {
    setPeriodo(id);
    if (PERIODOS[id]) { const [d, h] = PERIODOS[id][1](); setDesde(d); setHasta(h); }
  }

  const r = todos.datos && todos.datos.resumen;
  return (
    <Pagina titulo="Tienda online" icono="fa-globe-americas" sesion={sesion} ir={ir}
      ayuda="Los pedidos de la página web y la app: los que se recogen en recepción, los de delivery y todos los del período."
      acciones={<button type="button" className="btn btn-outline-dark fw-bold" onClick={() => ir('/delivery')}><i className="fas fa-truck me-2"></i>Ir a Delivery</button>}>
      <div className="mb-3" id="to-pestanas">
        <FiltrosRapidos valor={pestana} alCambiar={setPestana} opciones={[
          { id: 'recoger', texto: 'Por recoger', n: pendientes ? porRecoger.length : undefined, tipo: atrasados ? 'error' : porRecoger.length ? 'aviso' : '' },
          { id: 'delivery', texto: 'Delivery en curso', n: pendientes ? delivery.length : undefined },
          { id: 'todos', texto: 'Todos los pedidos' }
        ]} />
      </div>
      {falla ? <div className="alert alert-danger">{falla}</div> : null}

      {/* ---------- Por recoger ---------- */}
      <div hidden={pestana !== 'recoger'} className="to-tarjeta">
        <p className="small text-muted mb-2">Pagados en línea: la clienta los recoge en recepción presentando su DNI. Abajo, los entregados de los últimos 7 días.</p>
        <div className="table-responsive">
          <table className="table table-hover align-middle mb-0">
            <thead><tr><th>Pedido</th><th>Clienta</th><th className="d-none d-md-table-cell">Productos</th><th className="text-end">Total</th><th>Estado</th><th></th></tr></thead>
            <tbody id="tabla-pedidos-web">
              {pendientes === null ? <tr><td colSpan={6}><span className="gf-hueso d-block" style={{ height: 40 }}></span></td></tr>
                : !pagRecoger.filas.length ? <tr><td colSpan={6} className="text-center text-muted py-4">No hay pedidos para recoger.</td></tr>
                  : pagRecoger.filas.map(p => (
                    <tr key={p.id}>
                      <td className="text-nowrap"><b>{p.comprobante || `#${p.id}`}</b><div className="small text-muted">{fechaHora(p.fecha_venta)}</div></td>
                      <td><NombrePersona nombre={p.cliente} /><div className="small text-muted">DNI {p.documento || 'S/D'}{p.telefono ? ` · ${p.telefono}` : ''}</div></td>
                      <td className="small d-none d-md-table-cell">{p.productos}</td>
                      <td className="text-end monto text-nowrap">{soles(p.total)}</td>
                      <td>{p.entrega === 'Por recoger'
                        ? (p.dias >= 7 ? <><Estado tipo="error">Sin recoger hace {p.dias} días</Estado><div className="small text-danger">Llámala o anula el pago en Pagos (se reembolsa)</div></>
                          : <><Estado tipo="aviso">Por recoger</Estado><div className="small text-muted">{p.dias ? `hace ${p.dias} día(s)` : 'hoy'}{p.recordatorio_en ? ' · recordatorio enviado' : ''}</div></>)
                        : <><Estado tipo="ok">Entregado</Estado><div className="small text-muted">{p.entregado_por || ''}</div></>}</td>
                      <td className="text-end">{p.entrega === 'Por recoger' ? <AccionesFila acciones={[{ texto: 'Entregar', icono: 'fa-hand-holding', clase: 'btn-gym fw-bold', onClick: () => entregar(p) }]} /> : null}</td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
        <ControlesPagina lista={pagRecoger} />
      </div>

      {/* ---------- Delivery en curso ---------- */}
      <div hidden={pestana !== 'delivery'} className="to-tarjeta">
        <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
          <p className="small text-muted mb-0 flex-grow-1">Pedidos a domicilio que aún no llegan. El repartidor, el "listo" y la entrega se manejan en el módulo Delivery.</p>
          <button type="button" className="btn btn-gym btn-sm fw-bold" onClick={() => ir('/delivery')}><i className="fas fa-truck me-1"></i>Abrir Delivery</button>
        </div>
        <div className="table-responsive">
          <table className="table table-hover align-middle mb-0">
            <thead><tr><th>Pedido</th><th>Clienta</th><th className="d-none d-md-table-cell">Entrega en</th><th className="text-end">Total</th><th>Estado</th></tr></thead>
            <tbody id="tabla-delivery-online">
              {pendientes === null ? <tr><td colSpan={5}><span className="gf-hueso d-block" style={{ height: 40 }}></span></td></tr>
                : !pagDelivery.filas.length ? <tr><td colSpan={5} className="text-center text-muted py-4">No hay pedidos de delivery en curso.</td></tr>
                  : pagDelivery.filas.map(p => (
                    <tr key={p.id}>
                      <td className="text-nowrap"><b>{p.comprobante || `#${p.id}`}</b><div className="small text-muted">{fechaHora(p.fecha_venta)}</div></td>
                      <td><NombrePersona nombre={p.cliente} /><div className="small text-muted">{p.productos}</div></td>
                      <td className="small d-none d-md-table-cell">{p.direccion_envio}, {p.distrito_envio}{p.celular_envio ? <div className="text-muted">{p.celular_envio}</div> : null}</td>
                      <td className="text-end monto text-nowrap">{soles(p.total)}{p.contraentrega && p.estado_pago === 'Pendiente' ? <div className="small text-danger fw-bold">Cobrar al entregar</div> : null}</td>
                      <td><EstadoPedido p={p} />{p.repartidor && p.entrega === 'En camino' ? <div className="small text-muted">con {p.repartidor}</div> : null}</td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
        <ControlesPagina lista={pagDelivery} />
      </div>

      {/* ---------- Todos los pedidos del período ---------- */}
      <div hidden={pestana !== 'todos'}>
        <div className="d-flex flex-wrap align-items-center gap-2 mb-3" id="to-filtros">
          <FiltrosRapidos valor={periodo} alCambiar={elegirPeriodo} opciones={[...Object.entries(PERIODOS).map(([id, [texto]]) => ({ id, texto })), { id: 'otro', texto: 'Otro rango' }]} />
          {periodo === 'otro' ? (
            <span className="d-flex align-items-center gap-2">
              <input type="date" {...rangoFecha('filtro')} className="form-control form-control-sm" aria-label="Desde" value={desde} max={hasta} onChange={e => e.target.value && setDesde(e.target.value)} />
              <span className="small text-muted">a</span>
              <input type="date" {...rangoFecha('filtro')} className="form-control form-control-sm" aria-label="Hasta" value={hasta} min={desde} max={hoyTexto()} onChange={e => e.target.value && setHasta(e.target.value)} />
            </span>
          ) : <span className="small fw-bold text-muted">{fechaCorta(desde)}{desde !== hasta ? ` al ${fechaCorta(hasta)}` : ''}</span>}
          <select className="form-select form-select-sm w-auto ms-auto" id="to-tipo" aria-label="Entrega" value={tipo} onChange={e => setTipo(e.target.value)}>
            <option value="">Recojo y delivery</option><option value="Recojo">Solo recojo</option><option value="Delivery">Solo delivery</option>
          </select>
          <select className="form-select form-select-sm w-auto" id="to-pago" aria-label="Pago" value={pago} onChange={e => setPago(e.target.value)}>
            <option value="">En línea y al recibir</option><option value="linea">Pagados en línea</option><option value="recibir">Pagan al recibir</option>
          </select>
          <div className="to-buscar"><Buscador id="buscador-online" placeholder="Buscar por clienta, DNI o N.º de pedido" valor={todos.q} alCambiar={todos.buscar} /></div>
        </div>
        <div className="to-resumen" id="to-resumen">
          {r ? (
            <>
              <div><span>Pedidos</span><b>{r.pedidos}</b><small>{r.anulados ? `${r.anulados} anulado(s), no suman` : 'sin anulados'}</small></div>
              <div><span>Vendido online</span><b>{soles(r.vendido)}</b><small>cobrado {soles(r.cobrado)}{r.por_cobrar ? ` · por cobrar ${soles(r.por_cobrar)}` : ''}</small></div>
              <div><span>Recojo / Delivery</span><b>{r.recojo.n} / {r.delivery.n}</b><small>{soles(r.recojo.monto)} / {soles(r.delivery.monto)}</small></div>
              <div><span>En línea / Al recibir</span><b>{r.en_linea.n} / {r.al_recibir.n}</b><small>{soles(r.en_linea.monto)} / {soles(r.al_recibir.monto)}</small></div>
            </>
          ) : [0, 1, 2, 3].map(i => <span key={i} className="gf-hueso" style={{ height: 78, borderRadius: 14 }}></span>)}
        </div>
        <div className="to-tarjeta">
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead><tr><th>Pedido</th><th>Clienta</th><th className="d-none d-lg-table-cell">Productos</th><th>Entrega</th><th>Pago</th><th className="text-end">Total</th><th>Estado</th></tr></thead>
              <tbody id="tabla-online">
                {todos.error ? <tr><td colSpan={7} className="text-danger text-center">{todos.error}</td></tr>
                  : !todos.datos ? <tr><td colSpan={7}><span className="gf-hueso d-block" style={{ height: 40 }}></span></td></tr>
                    : !todos.filas.length ? <tr><td colSpan={7} className="text-center text-muted py-4">No hay pedidos online con esos filtros.</td></tr>
                      : todos.filas.map(p => (
                        <tr key={p.id} className={p.estado_pago === 'Cancelado' ? 'to-anulado' : ''}>
                          <td className="text-nowrap"><b>{p.comprobante || `#${p.id}`}</b><div className="small text-muted">{fechaHora(p.fecha.replace(' ', 'T'))}</div></td>
                          <td><NombrePersona nombre={p.cliente} /><div className="small text-muted">DNI {p.documento || 'S/D'}</div></td>
                          <td className="small d-none d-lg-table-cell">{p.productos}</td>
                          <td className="small text-nowrap">{p.tipo_entrega === 'Delivery' ? <><i className="fas fa-truck me-1"></i>Delivery<div className="text-muted">{p.distrito_envio}</div></> : <><i className="fas fa-store me-1"></i>Recojo</>}</td>
                          <td className="small"><Pago p={p} /></td>
                          <td className="text-end monto text-nowrap">{soles(p.total)}{p.costo_envio > 0 ? <div className="small text-muted">envío {soles(p.costo_envio)}</div> : null}</td>
                          <td><EstadoPedido p={p} /></td>
                        </tr>
                      ))}
              </tbody>
            </table>
          </div>
          <ControlesPagina lista={todos} />
        </div>
      </div>
    </Pagina>
  );
}
