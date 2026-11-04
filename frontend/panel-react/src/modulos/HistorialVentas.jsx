// =============================================
// GIRL FIT - Historial de Ventas y Transacciones
// =============================================
// Lista de todos los pagos agrupados por mes (con buscador y filtro por día o mes) y, arriba, los pedidos de
// la página web que la clienta recoge en recepción (se marcan como entregados aquí).
// Mismas rutas y mensajes que el módulo antiguo (frontend/panel/js/historial_ventas.js).
import { useCallback, useEffect, useMemo, useState } from 'react';
import Pagina from '../componentes/Pagina.jsx';
import { AccionesFila, Buscador, Estado, EstadoVacio, FiltrosRapidos, NombrePersona } from '../componentes/Ui.jsx';
import { api } from '../nucleo/api';
import { Swal, confirmar, error, escaparHTML, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { hoyTexto } from '../nucleo/util';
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

  // Recojo: se entrega en recepción. Delivery: llegó a la clienta (contraentrega: se cobra ahora y entra a la caja de hoy)
  async function entregar(p) {
    const id = Number(p.id);
    let cuerpo = {};
    if (p.tipo_entrega === 'Delivery' && p.contraentrega && p.estado_pago === 'Pendiente') {
      const r = await Swal.fire({
        title: 'Pedido entregado', icon: 'question',
        html: `<p class="mb-2">Cobra <b>S/ ${Number(p.total).toFixed(2)}</b> a ${escaparHTML(p.cliente)}. ¿Cómo pagó al recibir?</p>`,
        input: 'select', inputOptions: { Efectivo: 'Efectivo', Yape: 'Yape', Plin: 'Plin' }, inputPlaceholder: 'Elige cómo pagó',
        inputValidator: (v) => (v ? undefined : 'Elige cómo pagó'),
        showCancelButton: true, confirmButtonText: 'Cobrado y entregado', cancelButtonText: 'Cancelar'
      });
      if (!r.isConfirmed) return;
      cuerpo = { metodo_pago: r.value };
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

  // Delivery: sale del gimnasio con quien lo lleva (todavía no hay repartidor fijo)
  async function enviar(p) {
    const r = await Swal.fire({
      title: 'Enviar pedido', icon: 'info',
      html: `<p class="mb-1">${escaparHTML(p.direccion_envio || '')}, ${escaparHTML(p.distrito_envio || '')}</p>${p.referencia_envio ? `<p class="small text-muted mb-2">Ref.: ${escaparHTML(p.referencia_envio)}</p>` : ''}`,
      input: 'text', inputLabel: '¿Quién lo lleva?', inputPlaceholder: 'Ej.: Carlos (moto), Rappi, taxi...', inputAttributes: { maxlength: 100 },
      inputValidator: (v) => (v && v.trim().length >= 2 ? undefined : 'Escribe quién lleva el pedido'),
      showCancelButton: true, confirmButtonText: 'Salió del gimnasio', cancelButtonText: 'Cancelar'
    });
    if (!r.isConfirmed) return;
    try {
      await api(`/api/ventas/${p.id}/enviar`, { metodo: 'POST', cuerpo: { repartidor: r.value.trim() } });
      toast('Pedido en camino');
      cargarPedidos();
    } catch (e) { error('Error', e.message || 'No se pudo marcar como enviado'); }
  }

  const pendientes = pedidos ? pedidos.filter(p => p.entrega === 'Por recoger').length : 0;
  const porEnviar = pedidos ? pedidos.filter(p => p.entrega === 'Por enviar').length : 0;
  const enCamino = pedidos ? pedidos.filter(p => p.entrega === 'En camino').length : 0;
  const atrasados = pedidos ? pedidos.filter(p => p.entrega === 'Por recoger' && p.dias >= 7).length : 0;
  const mesActual = hoyTexto(new Date()).slice(0, 7);
  const mostrarBloque = !!fallaPedidos || (pedidos !== null && pedidos.length > 0);

  return (
    <Pagina titulo="Historial de Ventas y Transacciones" icono="fa-file-invoice-dollar" sesion={sesion} ir={ir}
      ayuda="Todos los pagos por mes y los pedidos de la web: los que se recogen en recepción y los de delivery."
      acciones={<button type="button" className="btn btn-gym fw-bold" onClick={() => ir('/pagos')}><i className="fas fa-plus me-2"></i>Registrar un pago</button>}>
      {/* Pedidos de la página web para recoger en recepción */}
      <div className={`table-container mb-4${mostrarBloque ? '' : ' d-none'}`} id="bloque-pedidos-web">
        <h5 className="fw-bold mb-3"><i className="fas fa-shopping-bag me-2" style={{ color: 'var(--gf-pink)' }}></i>Pedidos de la página web <span className="ms-2" id="pedidos-pendientes-badge">{pendientes ? <Estado tipo={atrasados ? 'error' : 'aviso'}>{`${pendientes} por recoger${atrasados ? ` · ${atrasados} con más de 7 días` : ''}`}</Estado> : null}{porEnviar ? <span className="ms-1"><Estado tipo="aviso">{`${porEnviar} delivery por enviar`}</Estado></span> : null}{enCamino ? <span className="ms-1"><Estado tipo="neutro">{`${enCamino} en camino`}</Estado></span> : null}</span></h5>
        <div className="table-responsive">
          <table className="table table-hover align-middle mb-0">
            <thead className="table-active"><tr><th>Fecha</th><th className="d-none d-md-table-cell">N.º venta</th><th>Clienta</th><th className="d-none d-md-table-cell">Productos</th><th className="text-end">Total</th><th>Estado</th><th></th></tr></thead>
            <tbody id="tabla-pedidos-web">
              {fallaPedidos ? <tr><td colSpan={7} className="text-danger text-center">{fallaPedidos}</td></tr>
                : pagPedidos.filas.map(p => (
                  <tr key={p.id}>
                    <td className="text-nowrap">{new Date(p.fecha_venta).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })}</td>
                    <td className="text-nowrap d-none d-md-table-cell">{p.comprobante || '-'}</td>
                    <td><NombrePersona nombre={p.cliente} /><div className="small text-muted">DNI {p.documento || 'S/D'}{p.telefono ? ' · ' + p.telefono : ''}</div></td>
                    <td className="small d-none d-md-table-cell">{p.productos || ''}
                      {p.tipo_entrega === 'Delivery' ? <div className="text-muted mt-1"><i className="fas fa-truck me-1"></i>{p.direccion_envio}, {p.distrito_envio}{p.referencia_envio ? ` (${p.referencia_envio})` : ''}{p.celular_envio ? ` · ${p.celular_envio}` : ''}</div> : null}</td>
                    <td className="text-end monto">S/ {Number(p.total).toFixed(2)}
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
                      : p.entrega === 'Por enviar' ? <AccionesFila acciones={[{ texto: 'Enviar', icono: 'fa-truck', clase: 'btn-gym fw-bold', onClick: () => enviar(p) }]} />
                        : p.entrega === 'En camino' ? <AccionesFila acciones={[{ texto: 'Entregado', icono: 'fa-check', clase: 'btn-gym fw-bold', onClick: () => entregar(p) }]} /> : null}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
          <ControlesPagina lista={pagPedidos} />
        <small className="text-muted d-block mt-2">Recojo: verifica el DNI de la clienta al entregar. Delivery: Enviar (anota quién lo lleva) y luego Entregado; la clienta ve cada paso en Mi cuenta.</small>
      </div>

      <div className="table-container">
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
          {ventas === null ? <div className="text-center py-5">Cargando historial...</div>
            : filtrados.length === 0 ? (
              <EstadoVacio icono="fa-file-invoice-dollar" texto="No hay transacciones registradas."
                detalle={filtrando ? 'Prueba con otras fechas o con otra búsqueda.' : 'Aquí aparecerán los pagos cuando se registren.'}
                accion={filtrando ? { texto: 'Limpiar filtros', icono: 'fa-times', onClick: limpiar } : { texto: 'Registrar un pago', icono: 'fa-plus', onClick: () => ir('/pagos') }} />
            ) : grupos.map(([mesYear, { clave, lista }]) => {
              const { n: cantidadMes, total: totalMes } = resumenMes.get(clave) || { n: lista.length, total: 0 };
              return (
                <details key={mesYear} className="hv-mes card border-0 shadow-sm mb-3" open={clave === mesActual || filtrando}>
                  <summary className="hv-cabecera d-flex flex-wrap align-items-center justify-content-between gap-2 px-3 py-3">
                    <div className="d-flex align-items-center gap-2">
                      <i className="fas fa-chevron-right hv-flecha"></i>
                      <span className="fw-bold">{mesYear}</span>
                      <span className="small text-muted">{cantidadMes} transacciones</span>
                    </div>
                    <div className="fw-bold text-success"><i className="fas fa-check-circle me-1"></i>Total: S/. {totalMes.toFixed(2)}</div>
                  </summary>
                  <div className="card-body p-0">
                    <div className="table-responsive">
                      <table className="table table-hover align-middle mb-0">
                        <thead className="table-active">
                          <tr><th className="d-none d-md-table-cell">ID</th><th>Día y Hora</th><th>Cliente</th><th className="d-none d-md-table-cell">Concepto</th><th className="d-none d-md-table-cell">Método</th><th>Monto</th><th className="d-none d-lg-table-cell">Nota de Venta</th><th>Estado</th></tr>
                        </thead>
                        <tbody>
                          {lista.map(v => {
                            const d = new Date(v.fecha_pago);
                            const diaNombre = d.toLocaleDateString('es-ES', { weekday: 'short' });
                            const fechaHora = d.toLocaleDateString('es-ES') + ' ' + d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
                            const est = estadoVisible(v.estado);
                            return (
                              <tr key={v.id}>
                                <td className="d-none d-md-table-cell"><span className="text-muted small">#{String(v.id)}</span></td>
                                <td><span className="text-capitalize text-muted" style={{ fontSize: '0.85rem' }}>{diaNombre}</span><br /><span className="fw-bold" style={{ fontSize: '0.9rem' }}>{fechaHora}</span></td>
                                <td><NombrePersona nombre={v.cliente_nombre || (v.Cliente && v.Cliente.nombre) || v.usuario_nombre} /></td>
                                <td className="d-none d-md-table-cell" style={{ maxWidth: 220 }}><span className="text-truncate d-block" title={v.concepto}>{v.concepto}</span></td>
                                <td className="d-none d-md-table-cell"><Estado tipo="neutro">{v.metodo_pago}</Estado></td>
                                <td><span className="monto" style={est === 'Anulado' ? { textDecoration: 'line-through' } : undefined}>S/. {parseFloat(v.monto).toFixed(2)}</span></td>
                                <td className="d-none d-lg-table-cell"><small className="text-muted">{v.comprobante || '-'}</small></td>
                                <td><Estado tipo={TIPO_ESTADO[est] || 'neutro'}>{est}</Estado></td>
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
