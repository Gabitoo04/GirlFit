// =============================================
// GIRL FIT - Historial de Ventas y Transacciones
// =============================================
// Lista de todos los pagos agrupados por mes (con buscador y filtro por día o mes) y, arriba, los pedidos de
// la página web que la clienta recoge en recepción (se marcan como entregados aquí). Diseño del prototipo: recuadro de
// pedidos para recoger, meses en tarjetas y cada cobro con el ícono de su tipo (membresía, tienda o delivery).
// Mismas rutas y mensajes que el módulo antiguo (frontend/panel/js/historial_ventas.js).
import { useCallback, useEffect, useMemo, useState } from 'react';
import Pagina from '../componentes/Pagina.jsx';
import { AccionesFila, Buscador, Estado, EstadoVacio, FiltrosRapidos, NombrePersona, TarjetasCargando } from '../componentes/Ui.jsx';
import { api } from '../nucleo/api';
import { confirmar, error, escaparHTML, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { hoyTexto } from '../nucleo/util';
import { pedirCobroAlRecibir } from '../componentes/PagoEnPartes.jsx';
import './HistorialVentas.css';
import { ControlesPagina, usePaginaLocal } from '../componentes/Paginado.jsx';
import { rangoFecha } from '../nucleo/fechas';

// Períodos rápidos: llenan Desde y Hasta
const PERIODOS = [{ id: 'hoy', texto: 'Hoy' }, { id: 'semana', texto: 'Esta semana' }, { id: 'mes', texto: 'Este mes' }];
function rangoDe(id) {
  const h = new Date();
  const hoy = hoyTexto(h);
  if (id === 'hoy') return { desde: hoy, hasta: hoy };
  if (id === 'semana') return { desde: hoyTexto(new Date(h.getFullYear(), h.getMonth(), h.getDate() - ((h.getDay() + 6) % 7))), hasta: hoy };
  return { desde: hoyTexto(new Date(h.getFullYear(), h.getMonth(), 1)), hasta: hoy };
}
// En pantalla "Cancelado" se muestra como "Anulado" (el dato guardado no cambia)
const estadoVisible = (e) => (e === 'Cancelado' ? 'Anulado' : e);
const TIPO_ESTADO = { Pagado: 'ok', Pendiente: 'aviso', Anulado: 'error' };
const ICONO_TIPO = { membresia: 'fa-id-card', tienda: 'fa-box', delivery: 'fa-truck', otro: 'fa-receipt' };
const soles = (n) => `S/ ${Number(n || 0).toFixed(2)}`;

export default function HistorialVentas({ sesion, ir }) {
  const [ventas, setVentas] = useState(null); // null = cargando
  const [pedidos, setPedidos] = useState(null); // null = aún no hay datos (el bloque se oculta)
  const [fallaPedidos, setFallaPedidos] = useState('');
  const [texto, setTexto] = useState('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');

  const cargarVentas = useCallback(async () => {
    try {
      setVentas(await api('/api/pagos')); // el endpoint general de pagos trae TODO
    } catch (e) {
      console.error(e);
      toast('Error al cargar el historial', 'error');
      setVentas(v => v || []);
    }
  }, []);

  const cargarPedidos = useCallback(async () => {
    try {
      setPedidos(await api('/api/ventas/pedidos-web'));
      setFallaPedidos('');
    } catch (e) { setFallaPedidos(e.message || 'No se pudieron cargar los pedidos web'); }
  }, []);

  useEffect(() => { cargarVentas(); cargarPedidos(); }, [cargarVentas, cargarPedidos]);
  // Los pagos y las ventas de la tienda cambian "cuentas" y "productos" en el servidor
  useTiempoReal(['cuentas', 'productos'], () => { cargarVentas(); cargarPedidos(); });

  const limpiar = () => { setDesde(''); setHasta(''); setTexto(''); };
  const periodo = (id) => { const r = rangoDe(id); setDesde(r.desde); setHasta(r.hasta); };
  const periodoActivo = (PERIODOS.find(p => { const r = rangoDe(p.id); return r.desde === desde && r.hasta === hasta; }) || {}).id || '';
  const filtrando = !!(texto || desde || hasta);

  const filtrados = useMemo(() => {
    let lista = ventas || [];
    const t = texto.toLowerCase();
    if (t) {
      lista = lista.filter(v => {
        const cliente = (v.usuario_nombre || v.cliente_nombre || '').toLowerCase();
        const concepto = (v.concepto || '').toLowerCase();
        const comprobante = (v.comprobante || '').toLowerCase();
        return cliente.includes(t) || concepto.includes(t) || comprobante.includes(t);
      });
    }
    if (desde) lista = lista.filter(v => hoyTexto(new Date(v.fecha_pago)) >= desde);
    if (hasta) lista = lista.filter(v => hoyTexto(new Date(v.fecha_pago)) <= hasta);
    return lista;
  }, [ventas, texto, desde, hasta]);

  // De más reciente a más antiguo, agrupado por mes
  const ordenadas = useMemo(() => [...filtrados].sort((a, b) => new Date(b.fecha_pago) - new Date(a.fecha_pago)), [filtrados]);
  const pagVentas = usePaginaLocal(ordenadas);
  const pagPedidos = usePaginaLocal(pedidos);
  const grupos = useMemo(() => {
    const mapa = new Map();
    pagVentas.filas.forEach(v => {
      const nombreMes = new Date(v.fecha_pago).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
      const titulo = nombreMes.charAt(0).toUpperCase() + nombreMes.slice(1);
      const clave = hoyTexto(new Date(v.fecha_pago)).slice(0, 7);
      if (!mapa.has(titulo)) mapa.set(titulo, { clave, lista: [] });
      mapa.get(titulo).lista.push(v);
    });
    return [...mapa.entries()];
  }, [pagVentas.filas]);
  // Total y cantidad de cada mes con TODOS sus pagos (no solo los de la página que se ve)
  const resumenMes = useMemo(() => {
    const r = new Map();
    ordenadas.forEach(v => {
      const clave = hoyTexto(new Date(v.fecha_pago)).slice(0, 7);
      const m = r.get(clave) || { n: 0, total: 0 };
      m.n++;
      if (v.estado === 'Pagado') m.total += parseFloat(v.monto) || 0;
      r.set(clave, m);
    });
    return r;
  }, [ordenadas]);

  // Recojo: se entrega en recepción (el delivery tiene su propio módulo, aunque esto también sirve para un delivery en camino)
  async function entregar(p) {
    const id = Number(p.id);
    let cuerpo = {};
    if (p.tipo_entrega === 'Delivery' && p.contraentrega && p.estado_pago === 'Pendiente') {
      cuerpo = await pedirCobroAlRecibir({ texto: `Cobra <b>S/ ${Number(p.total).toFixed(2)}</b> a ${escaparHTML(p.cliente)}. ¿Cómo pagó al recibir?`, total: Number(p.total) });
      if (!cuerpo) return;
    } else {
      const texto = p.tipo_entrega === 'Delivery' ? '¿El pedido ya llegó a la clienta?' : '¿Verificaste el DNI de la clienta y le entregaste los productos?';
      const si = await confirmar({ icono: 'question', titulo: 'Entregar pedido', texto, boton: 'Sí, entregado' });
      if (!si) return;
    }
    try {
      await api(`/api/ventas/${id}/entregar`, { metodo: 'POST', cuerpo });
      toast('Pedido entregado');
      cargarPedidos();
    } catch (e) { error('Error', e.message || 'No se pudo marcar como entregado'); }
  }

  const pendientes = pedidos ? pedidos.filter(p => p.entrega === 'Por recoger').length : 0;
  const porEnviar = pedidos ? pedidos.filter(p => p.entrega === 'Por enviar').length : 0;
  const enCamino = pedidos ? pedidos.filter(p => p.entrega === 'En camino').length : 0;
  const atrasados = pedidos ? pedidos.filter(p => p.entrega === 'Por recoger' && p.dias >= 7).length : 0;
  const mesActual = hoyTexto(new Date()).slice(0, 7);
  const mostrarBloque = !!fallaPedidos || (pedidos !== null && pedidos.length > 0);

  return (
    <Pagina titulo="Historial de Ventas y Transacciones" icono="fa-file-invoice-dollar" sesion={sesion} ir={ir}
      ayuda="Todos los pagos por mes y los pedidos de la web que se recogen en recepción. Los de delivery se manejan en el módulo Delivery."
      acciones={<button type="button" className="btn btn-gym fw-bold" onClick={() => ir('/pagos')}><i className="fas fa-plus me-2"></i>Registrar un pago</button>}>
      {/* Pedidos de la página web para recoger en recepción */}
      <div className={`hv-pedidos mb-4${mostrarBloque ? '' : ' d-none'}`} id="bloque-pedidos-web">
        <h5 className="hv-pedidos-titulo"><i className="fas fa-bag-shopping"></i><span className="flex-grow-1">Pedidos web para recoger en recepción</span><span id="pedidos-pendientes-badge">{pendientes ? <Estado tipo={atrasados ? 'error' : 'aviso'}>{`${pendientes} por recoger${atrasados ? ` · ${atrasados} con más de 7 días` : ''}`}</Estado> : null}{porEnviar ? <span className="ms-1"><Estado tipo="aviso">{`${porEnviar} delivery por enviar`}</Estado></span> : null}{enCamino ? <span className="ms-1"><Estado tipo="neutro">{`${enCamino} en camino`}</Estado></span> : null}</span></h5>
        <div className="table-responsive">
          <table className="table table-hover align-middle mb-0">
            <thead><tr><th>Fecha</th><th className="d-none d-md-table-cell">N.º venta</th><th>Clienta</th><th className="d-none d-md-table-cell">Productos</th><th className="text-end">Total</th><th>Estado</th><th></th></tr></thead>
            <tbody id="tabla-pedidos-web">
              {fallaPedidos ? <tr><td colSpan={7} className="text-danger text-center">{fallaPedidos}</td></tr>
                : pagPedidos.filas.map(p => (
                  <tr key={p.id}>
                    <td className="text-nowrap">{new Date(p.fecha_venta).toLocaleString('es-PE', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })}</td>
                    <td className="text-nowrap d-none d-md-table-cell">{p.comprobante || '-'}</td>
                    <td><NombrePersona nombre={p.cliente} /><div className="small text-muted">DNI {p.documento || 'S/D'}{p.telefono ? ' · ' + p.telefono : ''}</div></td>
                    <td className="small d-none d-md-table-cell">{p.productos || ''}
                      {p.tipo_entrega === 'Delivery' ? <div className="text-muted mt-1"><i className="fas fa-truck me-1"></i>{p.direccion_envio}, {p.distrito_envio}{p.referencia_envio ? ` (${p.referencia_envio})` : ''}{p.celular_envio ? ` · ${p.celular_envio}` : ''}</div> : null}</td>
                    <td className="text-end monto text-nowrap">{soles(p.total)}
                      {Number(p.costo_envio) > 0 ? <div className="small text-muted">incluye envío S/ {Number(p.costo_envio).toFixed(2)}</div> : null}
                      {p.contraentrega && p.estado_pago === 'Pendiente' ? <div className="small text-danger fw-bold">Cobrar al entregar</div> : null}</td>
                    <td>{p.entrega === 'Por recoger'
                      ? (p.dias >= 7
                        ? <><Estado tipo="error">Sin recoger hace {p.dias} días</Estado><div className="small text-danger">Llámala o anula el pago en Pagos (se reembolsa)</div></>
                        : <><Estado tipo="aviso">Por recoger</Estado><div className="small text-muted">{p.dias ? 'hace ' + p.dias + ' día(s)' : 'hoy'}{p.recordatorio_en ? ' · recordatorio enviado' : ''}</div></>)
                      : p.entrega === 'Por enviar' ? <><Estado tipo="aviso">Delivery · Por enviar</Estado><div className="small text-muted">{p.dias ? 'hace ' + p.dias + ' día(s)' : 'hoy'}</div></>
                        : p.entrega === 'En camino' ? <><Estado tipo="neutro">En camino</Estado><div className="small text-muted">con {p.repartidor}</div></>
                          : <><Estado tipo="ok">Entregado</Estado><div className="small text-muted">{p.entregado_por || ''}{p.tipo_entrega === 'Delivery' && p.repartidor ? ` · llevó ${p.repartidor}` : ''}</div></>}</td>
                    <td className="text-end">{p.entrega === 'Por recoger' ? <AccionesFila acciones={[{ texto: 'Entregar', icono: 'fa-hand-holding', clase: 'btn-gym fw-bold', onClick: () => entregar(p) }]} />
                      : p.tipo_entrega === 'Delivery' && p.entrega !== 'Entregado' ? <AccionesFila acciones={[{ texto: 'Ver en Delivery', icono: 'fa-truck', clase: 'btn-outline-primary', onClick: () => ir('/delivery') }]} /> : null}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
          <ControlesPagina lista={pagPedidos} />
        <small className="text-muted d-block mt-2">Recojo: verifica el DNI de la clienta al entregar. Los pedidos de delivery (repartidor, listo, en camino) se manejan en el módulo Delivery.</small>
      </div>

      <div>
        <div className="d-flex flex-wrap gap-3 align-items-end mb-3">
          <div className="flex-grow-1" style={{ minWidth: 220, maxWidth: 420 }}>
            <Buscador id="buscador-historial" placeholder="Buscar por clienta, N.º de venta o concepto" valor={texto} alCambiar={setTexto} />
          </div>
          <div>
            <label className="form-label small fw-bold mb-1" htmlFor="filtroDesde">Desde</label>
            <input type="date" {...rangoFecha('filtro')} id="filtroDesde" className="form-control" value={desde} onChange={(e) => setDesde(e.target.value)} />
          </div>
          <div>
            <label className="form-label small fw-bold mb-1" htmlFor="filtroHasta">Hasta</label>
            <input type="date" {...rangoFecha('filtro')} id="filtroHasta" className="form-control" value={hasta} onChange={(e) => setHasta(e.target.value)} />
          </div>
          <button type="button" className="btn btn-outline-secondary" onClick={limpiar} disabled={!filtrando}><i className="fas fa-times me-1"></i>Limpiar filtros</button>
        </div>
        <div className="mb-3"><FiltrosRapidos opciones={PERIODOS} valor={periodoActivo} alCambiar={periodo} /></div>

        <div id="contenedor-ventas">
          {ventas === null ? <TarjetasCargando cantidad={3} />
            : filtrados.length === 0 ? (
              <EstadoVacio icono="fa-file-invoice-dollar" texto="No hay transacciones registradas."
                detalle={filtrando ? 'Prueba con otras fechas o con otra búsqueda.' : 'Aquí aparecerán los pagos cuando se registren.'}
                accion={filtrando ? { texto: 'Limpiar filtros', icono: 'fa-times', onClick: limpiar } : { texto: 'Registrar un pago', icono: 'fa-plus', onClick: () => ir('/pagos') }} />
            ) : grupos.map(([mesYear, { clave, lista }]) => {
              const { n: cantidadMes, total: totalMes } = resumenMes.get(clave) || { n: lista.length, total: 0 };
              return (
                <details key={mesYear} className="hv-mes mb-3" open={clave === mesActual || filtrando}>
                  <summary className="hv-cabecera d-flex flex-wrap align-items-center justify-content-between gap-2 px-3 py-3">
                    <div className="d-flex align-items-center gap-2">
                      <i className="fas fa-chevron-right hv-flecha"></i>
                      <span className="fw-bold">{mesYear}</span>
                      <span className="small text-muted">{cantidadMes} transacciones</span>
                    </div>
                    <div className="hv-total">Cobrado <b>{soles(totalMes)}</b></div>
                  </summary>
                  <div className="card-body p-0">
                    <div className="table-responsive">
                      <table className="table table-hover align-middle mb-0">
                        <thead>
                          <tr><th>Día</th><th>Concepto</th><th className="d-none d-md-table-cell">Método</th><th className="text-end">Monto</th><th>Estado</th></tr>
                        </thead>
                        <tbody>
                          {lista.map(v => {
                            const d = new Date(v.fecha_pago);
                            const est = estadoVisible(v.estado);
                            return (
                              <tr key={v.id} className={est === 'Anulado' ? 'hv-anulado' : ''}>
                                <td className="text-nowrap"><span className="hv-dia">{d.toLocaleDateString('es-PE', { weekday: 'short', day: '2-digit', month: 'short' })}</span><span className="hv-hora">{d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false })}</span></td>
                                <td>
                                  <div className="hv-concepto">
                                    <span className={`pagos-tipo ${v.tipo || 'otro'}`}><i className={`fas ${ICONO_TIPO[v.tipo] || 'fa-receipt'}`}></i></span>
                                    <div className="min-w-0">
                                      <div className="fw-bold hv-concepto-texto" title={v.concepto}>{v.concepto}</div>
                                      <div className="small text-muted"><NombrePersona nombre={v.cliente_nombre || (v.Cliente && v.Cliente.nombre) || v.usuario_nombre} />{v.comprobante ? ` · ${v.comprobante}` : ''}</div>
                                    </div>
                                  </div>
                                </td>
                                <td className="d-none d-md-table-cell small text-muted">{v.metodo_detalle || v.metodo_pago}</td>
                                <td className="text-end text-nowrap"><span className="monto">{soles(v.monto)}</span></td>
                                <td><Estado tipo={TIPO_ESTADO[est] || 'neutro'}>{est === 'Pendiente' ? 'Por validar' : est}</Estado></td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </details>
              );
            })}
          <ControlesPagina lista={pagVentas} />
        </div>
      </div>
    </Pagina>
  );
}
