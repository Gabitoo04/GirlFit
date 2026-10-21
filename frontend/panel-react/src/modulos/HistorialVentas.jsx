// =============================================
// GIRL FIT - Historial de Ventas y Transacciones
// =============================================
// Lista de todos los pagos agrupados por mes (con buscador y filtro por día o mes) y, arriba, los pedidos de
// la página web que la clienta recoge en recepción (se marcan como entregados aquí).
// Mismas rutas y mensajes que el módulo antiguo (frontend/panel/js/historial_ventas.js).
import { useCallback, useEffect, useMemo, useState } from 'react';
import Pagina from '../componentes/Pagina.jsx';
import { api } from '../nucleo/api';
import { confirmar, error, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { hoyTexto } from '../nucleo/util';

// Color por método de pago
const METODO_COLOR = { Yape: '#6f42c1', Plin: '#198754', Efectivo: '#0dcaf0', Transferencia: '#0d6efd', Tarjeta: '#fd7e14' };

export default function HistorialVentas({ sesion, ir }) {
  const [ventas, setVentas] = useState(null); // null = cargando
  const [pedidos, setPedidos] = useState(null); // null = aún no hay datos (el bloque se oculta)
  const [fallaPedidos, setFallaPedidos] = useState('');
  const [texto, setTexto] = useState('');
  const [dia, setDia] = useState('');
  const [mes, setMes] = useState('');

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

  // Día y mes se excluyen entre sí (al elegir uno se limpia el otro)
  const cambiarDia = (v) => { setDia(v); if (v) setMes(''); };
  const cambiarMes = (v) => { setMes(v); if (v) setDia(''); };
  const limpiar = () => { setDia(''); setMes(''); setTexto(''); };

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
    if (dia) lista = lista.filter(v => hoyTexto(new Date(v.fecha_pago)) === dia);
    else if (mes) lista = lista.filter(v => hoyTexto(new Date(v.fecha_pago)).slice(0, 7) === mes);
    return lista;
  }, [ventas, texto, dia, mes]);

  // De más reciente a más antiguo, agrupado por mes
  const grupos = useMemo(() => {
    const ordenadas = [...filtrados].sort((a, b) => new Date(b.fecha_pago) - new Date(a.fecha_pago));
    const mapa = new Map();
    ordenadas.forEach(v => {
      const nombreMes = new Date(v.fecha_pago).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
      const titulo = nombreMes.charAt(0).toUpperCase() + nombreMes.slice(1);
      if (!mapa.has(titulo)) mapa.set(titulo, []);
      mapa.get(titulo).push(v);
    });
    return [...mapa.entries()];
  }, [filtrados]);

  async function entregar(id) {
    const si = await confirmar({ icono: 'question', titulo: 'Entregar pedido', texto: '¿Verificaste el DNI de la clienta y le entregaste los productos?', boton: 'Sí, entregado' });
    if (!si) return;
    try {
      await api(`/api/ventas/${id}/entregar`, { metodo: 'POST' });
      toast('Pedido entregado');
      cargarPedidos();
    } catch (e) { error('Error', e.message || 'No se pudo marcar como entregado'); }
  }

  const pendientes = pedidos ? pedidos.filter(p => p.entrega === 'Por recoger').length : 0;
  const atrasados = pedidos ? pedidos.filter(p => p.entrega === 'Por recoger' && p.dias >= 7).length : 0;
  const mostrarBloque = !!fallaPedidos || (pedidos !== null && pedidos.length > 0);

  return (
    <Pagina titulo="Historial de Ventas y Transacciones" icono="fa-file-invoice-dollar" sesion={sesion} ir={ir}>
      {/* Pedidos de la página web para recoger en recepción */}
      <div className={`table-container mb-4${mostrarBloque ? '' : ' d-none'}`} id="bloque-pedidos-web">
        <h5 className="fw-bold mb-3"><i className="fas fa-shopping-bag me-2" style={{ color: 'var(--gf-pink)' }}></i>Pedidos de la página web <span className="badge bg-warning text-dark ms-1" id="pedidos-pendientes-badge">{pendientes ? `${pendientes} por recoger${atrasados ? ` · ${atrasados} con más de 7 días` : ''}` : ''}</span></h5>
        <div className="table-responsive">
          <table className="table table-hover align-middle mb-0">
            <thead className="table-active"><tr><th>Fecha</th><th>NV</th><th>Clienta</th><th>Productos</th><th className="text-end">Total</th><th>Estado</th><th></th></tr></thead>
            <tbody id="tabla-pedidos-web">
              {fallaPedidos ? <tr><td colSpan={7} className="text-danger text-center">{fallaPedidos}</td></tr>
                : (pedidos || []).map(p => (
                  <tr key={p.id}>
                    <td className="text-nowrap">{new Date(p.fecha_venta).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })}</td>
                    <td className="text-nowrap">{p.comprobante || '-'}</td>
                    <td><strong>{p.cliente}</strong><div className="small text-muted">DNI {p.documento || 'S/D'}{p.telefono ? ' · ' + p.telefono : ''}</div></td>
                    <td className="small">{p.productos || ''}</td>
                    <td className="text-end fw-bold">S/ {Number(p.total).toFixed(2)}</td>
                    <td>{p.entrega === 'Por recoger'
                      ? (p.dias >= 7
                        ? <><span className="badge bg-danger">Sin recoger hace {p.dias} días</span><div className="small text-danger">Llámala o anula el pago en Pagos (se reembolsa)</div></>
                        : <><span className="badge bg-warning text-dark">Por recoger</span><div className="small text-muted">{p.dias ? 'hace ' + p.dias + ' día(s)' : 'hoy'}{p.recordatorio_en ? ' · recordatorio enviado' : ''}</div></>)
                      : <><span className="badge bg-success">Entregado</span><div className="small text-muted">{p.entregado_por || ''}</div></>}</td>
                    <td>{p.entrega === 'Por recoger' ? <button type="button" className="btn btn-sm btn-gym fw-bold" onClick={() => entregar(Number(p.id))}><i className="fas fa-hand-holding me-1"></i>Entregar</button> : null}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        <small className="text-muted d-block mt-2">Pagados en línea. Verifica el DNI de la clienta al entregar.</small>
      </div>

      <div className="table-container">
        <div className="d-flex justify-content-between mb-3 flex-wrap gap-2">
          <div className="input-group" style={{ maxWidth: 300 }}>
            <span className="input-group-text"><i className="fas fa-search"></i></span>
            <input type="text" className="form-control" id="buscador-historial" placeholder="Buscar por cliente, NV o concepto..." value={texto} onChange={(e) => setTexto(e.target.value)} />
          </div>
          <div className="d-flex gap-2 ms-auto">
            <div className="input-group" style={{ width: 'auto' }}>
              <input type="date" id="filtroDia" className="form-control" title="Filtrar por día exacto" value={dia} onChange={(e) => cambiarDia(e.target.value)} />
            </div>
            <div className="input-group" style={{ width: 'auto' }}>
              <input type="month" id="filtroMes" className="form-control" title="Filtrar por mes completo" value={mes} onChange={(e) => cambiarMes(e.target.value)} />
            </div>
            <button type="button" className="btn btn-outline-secondary" title="Limpiar Filtros" onClick={limpiar}><i className="fas fa-times"></i></button>
          </div>
        </div>

        <div id="contenedor-ventas">
          {ventas === null ? <div className="text-center py-5">Cargando historial...</div>
            : filtrados.length === 0 ? <div className="text-center text-muted py-5"><i className="fas fa-file-invoice-dollar fa-3x mb-3"></i><p>No hay transacciones registradas.</p></div>
              : grupos.map(([mesYear, lista]) => {
                const totalMes = lista.filter(v => v.estado === 'Pagado').reduce((acc, v) => acc + (parseFloat(v.monto) || 0), 0);
                return (
                  <div key={mesYear} className="card border-0 shadow-sm mb-4" style={{ borderRadius: 12, overflow: 'hidden' }}>
                    <div className="d-flex align-items-center justify-content-between px-4 py-3" style={{ background: 'linear-gradient(135deg, #dee2e6 0%, #d1d4d7 100%)', borderBottom: '1px solid #dee2e6' }}>
                      <div className="d-flex align-items-center gap-2">
                        <i className="far fa-calendar-alt" style={{ color: '#495057' }}></i>
                        <span className="fw-bold" style={{ color: '#495057', fontSize: '1rem' }}>{mesYear}</span>
                        <span className="badge rounded-pill ms-2" style={{ backgroundColor: '#6c757d', color: '#fff', fontSize: '0.75rem' }}>{lista.length} transacciones</span>
                      </div>
                      <div className="fw-bold" style={{ color: '#28a745', fontSize: '0.95rem' }}>
                        <i className="fas fa-check-circle me-1"></i>Total: S/. {totalMes.toFixed(2)}
                      </div>
                    </div>
                    <div className="card-body p-0">
                      <div className="table-responsive">
                        <table className="table table-hover align-middle mb-0">
                          <thead className="table-active">
                            <tr><th>ID</th><th>Día y Hora</th><th>Cliente</th><th>Concepto</th><th>Método</th><th>Monto</th><th>Nota de Venta</th><th>Estado</th></tr>
                          </thead>
                          <tbody>
                            {lista.map(v => {
                              const d = new Date(v.fecha_pago);
                              const diaNombre = d.toLocaleDateString('es-ES', { weekday: 'short' });
                              const fechaHora = d.toLocaleDateString('es-ES') + ' ' + d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
                              return (
                                <tr key={v.id} style={{ borderBottom: '1px solid #f0f0f0' }}>
                                  <td style={{ padding: '12px 16px' }}><span className="badge bg-light text-dark border fw-normal">#{String(v.id)}</span></td>
                                  <td><span className="text-capitalize text-muted" style={{ fontSize: '0.85rem' }}>{diaNombre}</span><br /><span className="fw-bold" style={{ fontSize: '0.9rem' }}>{fechaHora}</span></td>
                                  <td><span className="fw-bold">{v.cliente_nombre || (v.Cliente && v.Cliente.nombre) || v.usuario_nombre || '-'}</span></td>
                                  <td style={{ maxWidth: 220 }}><span className="text-truncate d-block" title={v.concepto}>{v.concepto}</span></td>
                                  <td><span className="badge rounded-pill" style={{ backgroundColor: METODO_COLOR[v.metodo_pago] || '#6c757d', color: '#fff' }}>{v.metodo_pago}</span></td>
                                  <td><span className="fw-bold" style={{ color: '#495057', fontSize: '1rem' }}>S/. {parseFloat(v.monto).toFixed(2)}</span></td>
                                  <td><small className="text-muted">{v.comprobante || '-'}</small></td>
                                  <td><span className={`badge rounded-pill ${v.estado === 'Pagado' ? 'bg-success' : v.estado === 'Pendiente' ? 'bg-warning text-dark' : 'bg-secondary'}`}>{v.estado}</span></td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                );
              })}
        </div>
      </div>
    </Pagina>
  );
}
