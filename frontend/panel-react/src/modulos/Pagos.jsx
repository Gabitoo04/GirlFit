// =============================================
// GIRL FIT - Módulo Pagos (registro de pagos, anulación y renovación de membresía)
// =============================================
// Pasado a React desde frontend/panel/js/pagos.js. Mismas rutas de la API, mismos cálculos y mensajes.
//   - Lista paginada con búsqueda en el servidor (usePaginado).
//   - Registrar / editar pago en ventana; los pagos no se borran: se anulan con motivo.
//   - Renovar membresía: cobra y extiende en una sola operación (el servidor calcula las fechas).
//   - Nota de venta: ventana aparte armada con el DOM (sin HTML a mano) y lista para imprimir.
import { useCallback, useEffect, useRef, useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import Pagina from '../componentes/Pagina.jsx';
import { Campo, CampoNumero, Selector } from '../componentes/Campos.jsx';
import { ControlesPagina, usePaginado } from '../componentes/Paginado.jsx';
import { AccionesFila, Buscador, Estado, FilaVacia, FiltrosRapidos, NombrePersona } from '../componentes/Ui.jsx';
import { api } from '../nucleo/api';
import { Swal, escaparHTML, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { hoyTexto } from '../nucleo/util';
import './Pagos.css';

const METODOS = [
  { valor: 'Efectivo', texto: 'Efectivo' }, { valor: 'Yape', texto: 'Yape' }, { valor: 'Plin', texto: 'Plin' },
  { valor: 'Tarjeta', texto: 'Tarjeta (POS)' }, { valor: 'Transferencia', texto: 'Transferencia' }
];
// Atajos de concepto: llenan el campo, que se puede seguir escribiendo
const ATAJOS_CONCEPTO = [
  { texto: 'Membresía', valor: 'Membresía' }, { texto: 'Producto', valor: 'Producto' },
  { texto: 'Clase suelta', valor: 'Clase suelta' }, { texto: 'Otro', valor: '' }
];
const soles = (n) => `S/ ${Number(n || 0).toFixed(2)}`;
const esHoy = (f) => hoyTexto(new Date(f)) === hoyTexto();
const PAGO_VACIO = { id: '', cliente_id: '', concepto: '', monto: '', metodo: 'Efectivo', estado: 'Pagado', comprobante: '', bloqueado: false };
const fmt = (s) => s.split('-').reverse().join('/');
const nombreDe = (p) => (p.Cliente ? p.Cliente.nombre : (p.cliente_nombre || 'Desconocido'));

// Nota de venta en una ventana nueva, armada con el DOM y lista para imprimir
const ESTILO_NOTA = `
  body { font-family: 'Arial', sans-serif; padding: 20px; background: #f8f9fa; color: #333; }
  .receipt { max-width: 400px; margin: 0 auto; background: #fff; padding: 30px; border-radius: 12px; box-shadow: 0 4px 15px rgba(0,0,0,0.1); }
  .header { text-align: center; border-bottom: 2px dashed #eee; padding-bottom: 20px; margin-bottom: 20px; }
  .logo { max-width: 150px; margin-bottom: 15px; }
  .title { font-size: 20px; font-weight: bold; margin: 0; color: #ff2a7a; text-transform: uppercase; letter-spacing: 1px; }
  .subtitle { font-size: 14px; color: #777; margin-top: 5px; }
  .row { display: flex; justify-content: space-between; margin-bottom: 12px; font-size: 14px; border-bottom: 1px solid #f9f9f9; padding-bottom: 5px; }
  .row:last-child { border-bottom: none; }
  .label { font-weight: bold; color: #555; }
  .value { text-align: right; color: #111; }
  .total-row { display: flex; justify-content: space-between; margin-top: 20px; padding-top: 15px; border-top: 2px solid #ff2a7a; font-size: 18px; font-weight: bold; }
  .footer { text-align: center; margin-top: 30px; font-size: 12px; color: #888; }
  .badge { display: inline-block; padding: 3px 8px; border-radius: 4px; font-size: 12px; color: #fff; background: #6c757d; }
  .badge-success { background: #198754; }
  .badge-warning { background: #ffc107; color: #000; }
  @media print {
    @page { margin: 0; }
    body { margin: 1cm; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }`;

function imprimirComprobante(p) {
  const ventana = window.open('', '_blank', 'width=800,height=600');
  if (!ventana) return;
  const doc = ventana.document;
  const el = (etiqueta, clase, texto) => {
    const e = doc.createElement(etiqueta);
    if (clase) e.className = clase;
    if (texto !== undefined) e.textContent = texto;
    return e;
  };
  const fila = (etiqueta, valor) => {
    const f = el('div', 'row');
    f.append(el('span', 'label', etiqueta));
    const v = el('span', 'value');
    if (typeof valor === 'string') v.textContent = valor; else v.append(valor);
    f.append(v);
    return f;
  };
  doc.title = `Nota de Venta #${p.id}`;
  const estilo = doc.createElement('style');
  estilo.textContent = ESTILO_NOTA;
  doc.head.append(estilo);

  const logo = el('img', 'logo');
  logo.src = `${window.location.origin}/img/logo.png`;
  logo.alt = 'Logo';
  const cabecera = el('div', 'header');
  cabecera.append(logo, el('p', 'title', 'Nota de Venta'), el('p', 'subtitle', `N° ${p.comprobante ? p.comprobante : 'GF-000' + p.id}`));

  const estado = el('span', `badge ${p.estado === 'Pagado' ? 'badge-success' : 'badge-warning'}`, p.estado);
  const total = el('div', 'total-row');
  const montoTotal = el('span', '', `S/. ${Number(p.monto).toFixed(2)}`);
  montoTotal.style.color = '#ff2a7a';
  total.append(el('span', '', 'TOTAL'), montoTotal);
  const pie = el('div', 'footer');
  pie.append(el('p', '', '¡Gracias por tu preferencia!'));

  const recibo = el('div', 'receipt');
  recibo.append(
    cabecera,
    fila('Fecha y Hora:', new Date(p.fecha_pago).toLocaleString('es-PE')),
    fila('Cliente:', nombreDe(p)),
    fila('Concepto:', p.concepto),
    fila('Método:', p.metodo_pago),
    fila('Estado:', estado),
    total, pie
  );
  doc.body.append(recibo);
  // Sin <script> ni onerror dentro de la ventana: la política CSP del sistema también rige ahí
  logo.addEventListener('error', () => { logo.style.display = 'none'; });
  setTimeout(() => { ventana.print(); ventana.close(); }, 500);
}

export default function Pagos({ sesion, ir, ruta }) {
  const perfil = String(sesion.perfil || '').toLowerCase();
  const esCliente = perfil === 'usuario' || perfil === 'cliente';

  const lista = usePaginado('/api/pagos');
  const [clientes, setClientes] = useState([]); // clientas activas (formulario de pago)
  const [pago, setPago] = useState(null); // pago del formulario abierto (null = cerrado)
  const [renovar, setRenovar] = useState(null); // datos de la ventana de renovación (null = cerrada)
  const [resumen, setResumen] = useState(null); // { d } o { error } de la previsualización
  const [resumenListo, setResumenListo] = useState(false);
  const [procesando, setProcesando] = useState(false);
  const selCliente = useRef(null);
  const [filtro, setFiltro] = useState('todos'); // todos | hoy (sobre los pagos de la página)
  const [cajaHoy, setCajaHoy] = useState(null); // { total, cantidad } del día, de /api/caja (null = no disponible)

  const cargarClientes = useCallback(async () => {
    try { setClientes((await api('/api/clientes')).filter(c => c.estado === 'Activo')); } catch (e) { console.error(e); }
  }, []);
  // Total cobrado hoy: lo calcula el servidor (/api/caja). Si la usuaria no tiene acceso a Caja, se suma lo que hay en pantalla
  const cargarCajaHoy = useCallback(async () => {
    try { const d = await api(`/api/caja?fecha=${hoyTexto()}`); setCajaHoy({ total: d.actual.totalCobrado, cantidad: d.actual.cantidadPagos }); } catch { setCajaHoy(null); }
  }, []);
  useEffect(() => { cargarClientes(); cargarCajaHoy(); }, [cargarClientes, cargarCajaHoy]);
  useEffect(() => { if (lista.error) toast(lista.error, 'error'); }, [lista.error]);
  useTiempoReal(['cuentas'], () => { lista.recargar(); cargarClientes(); cargarCajaHoy(); });

  // ---------- Registrar / editar pago ----------
  const abrirCrear = () => setPago({ ...PAGO_VACIO });
  const abrirEditar = (p) => setPago({
    id: p.id, cliente_id: String(p.cliente_id ?? ''), concepto: p.concepto || '', monto: String(p.monto ?? ''),
    metodo: p.metodo_pago, estado: p.estado, comprobante: p.comprobante || '', bloqueado: p.estado === 'Pagado'
  });
  // Atajo de concepto: llena el campo (se puede seguir escribiendo)
  const ponerAtajo = (valor) => setPago(p => ({ ...p, concepto: valor }));
  const ponerP = (campo) => (valor) => setPago(p => ({ ...p, [campo]: valor }));

  async function guardarPago(ev) {
    ev.preventDefault();
    const { id, cliente_id, concepto, monto, metodo, estado, comprobante } = pago;
    try {
      await api(id ? `/api/pagos/${id}` : '/api/pagos', { metodo: id ? 'PUT' : 'POST', cuerpo: { cliente_id, concepto, monto, metodo_pago: metodo, estado, comprobante } });
      setPago(null);
      lista.recargar();
      toast(id ? 'Pago actualizado correctamente' : 'Pago registrado correctamente', 'success');
    } catch (e) {
      toast(e.estado ? ((e.datos && e.datos.error) || 'Error al guardar') : 'Error de conexión', 'error');
    }
  }

  // Los pagos no se borran: se anulan con motivo (queda en el historial y en la bitácora)
  async function anularPago(p) {
    const r = await Swal.fire({
      title: 'Anular pago',
      html: `<b>${escaparHTML(p.comprobante || '#' + p.id)}</b> · S/ ${Number(p.monto).toFixed(2)}<br>
           <small class="text-muted">El pago quedará como "Anulado" en el historial. Si pertenece a una membresía, esta se cancelará; si es una venta, se devolverá el stock. Si se cobró en línea, se reembolsará en la pasarela.</small>`,
      input: 'text', inputLabel: 'Motivo de la anulación', inputPlaceholder: 'Ej.: cobro duplicado, error de monto...',
      inputValidator: (v) => ((!v || v.trim().length < 5) ? 'Escribe el motivo (mínimo 5 caracteres)' : undefined),
      icon: 'warning', showCancelButton: true, confirmButtonColor: '#d33', confirmButtonText: 'Anular pago', cancelButtonText: 'Cancelar'
    });
    if (!r.isConfirmed) return;
    try {
      const d = await api(`/api/pagos/${p.id}/anular`, { metodo: 'POST', cuerpo: { motivo: r.value.trim() } });
      const extra = [d.membresiaCancelada ? `Membresía "${d.membresiaCancelada.tipo}" cancelada` : '', d.stockDevuelto ? 'Stock devuelto' : '', d.reembolsado ? 'Reembolsado en la pasarela' : '', ...(d.notasCredito || []).map(n => `Nota de crédito ${n.serie}-${n.numero} para la boleta ${n.boleta}`)].filter(Boolean).join(' · ');
      toast('Pago anulado' + (extra ? ` · ${extra}` : ''), 'success');
      lista.recargar();
    } catch (e) { Swal.fire('Error', e.message, 'error'); }
  }

  // ---------- Renovar membresía ----------
  async function abrirRenovacion(clienteIdPreseleccionado) {
    setResumen(null);
    setResumenListo(false);
    try {
      const [c, p] = await Promise.all([api('/api/clientes'), api('/api/catalogo')]);
      setRenovar({
        clientes: c.filter(x => x.estado === 'Activo'), planes: p.filter(x => x.estado === 'Activo'),
        buscar: '', clienteId: clienteIdPreseleccionado ? String(clienteIdPreseleccionado) : '', planId: '', metodo: 'Efectivo'
      });
    } catch (e) { Swal.fire('Error', 'No se pudieron cargar clientas o membresías', 'error'); }
  }
  const ponerR = (campo) => (valor) => setRenovar(r => ({ ...r, [campo]: valor }));

  // Clientas que coinciden con la búsqueda (DNI o nombre)
  const f = renovar ? renovar.buscar.trim().toLowerCase() : '';
  const filtradas = renovar ? renovar.clientes.filter(c => !f || (c.documento || '').includes(f) || c.nombre.toLowerCase().includes(f)) : [];
  const clienteSel = renovar && filtradas.some(c => String(c.id) === renovar.clienteId) ? renovar.clienteId : '';
  const planSel = renovar ? renovar.planId : '';

  // Sin selección en la lista, la clienta queda sin marcar
  useEffect(() => { if (renovar && !clienteSel && selCliente.current) selCliente.current.selectedIndex = -1; });

  // Muestra "Inicia / Vence" calculado por el servidor antes de cobrar
  const abierta = !!renovar;
  useEffect(() => {
    setResumenListo(false);
    if (!abierta || !clienteSel || !planSel) { setResumen(null); return undefined; }
    let vigente = true;
    api(`/api/membresias/renovar/previsualizar?cliente_id=${encodeURIComponent(clienteSel)}&plan_id=${encodeURIComponent(planSel)}`)
      .then(d => { if (vigente) { setResumen({ d }); setResumenListo(true); } })
      .catch(e => { if (vigente) setResumen({ error: e.message || 'No se pudo calcular la renovación' }); });
    return () => { vigente = false; };
  }, [abierta, clienteSel, planSel]);

  async function confirmarRenovacion(ev) {
    ev.preventDefault();
    setProcesando(true);
    try {
      const d = await api('/api/membresias/renovar', { metodo: 'POST', cuerpo: { cliente_id: clienteSel, plan_id: planSel, metodo_pago: renovar.metodo } });
      setRenovar(null);
      const nueva = await lista.recargar(); // el pago nuevo ya está en la lista para poder imprimirlo
      const r = await Swal.fire({
        icon: 'success', title: 'Membresía renovada',
        html: `Vigente del <b>${fmt(d.inicio)}</b> al <b>${fmt(d.vencimiento)}</b><br>Comprobante: <b>${escaparHTML(d.comprobante)}</b>`,
        showCancelButton: true, confirmButtonText: 'Imprimir comprobante', cancelButtonText: 'Cerrar'
      });
      const p = nueva && nueva.filas.find(x => x.id === d.pago_id);
      if (r.isConfirmed && p) imprimirComprobante(p);
    } catch (e) { Swal.fire('Error', e.message, 'error'); }
    setProcesando(false);
  }

  // pagos?renovar=ID abre la ventana con la clienta elegida (enlace desde Membresías)
  const atendida = useRef('');
  useEffect(() => {
    const id = new URLSearchParams(String(ruta || '').split('?')[1] || '').get('renovar');
    if (!id) { atendida.current = ''; return; }
    if (atendida.current === ruta) return;
    atendida.current = ruta;
    abrirRenovacion(id);
  }, [ruta]);

  // ---------- Pantalla ----------
  // "Hoy" filtra los pagos cargados en pantalla (la API de la lista no filtra por fecha). El total de arriba es
  // siempre el exacto del día (de Cierre de Caja), así nunca muestra una suma parcial.
  const visibles = lista.filas.filter(p => filtro === 'todos' || esHoy(p.fecha_pago));
  const opcionesFiltro = [{ id: 'todos', texto: 'Todos' }, { id: 'hoy', texto: 'Solo hoy' }];

  const acciones = esCliente ? null : (
    <>
      <button type="button" className="btn btn-outline-dark fw-bold" onClick={() => abrirRenovacion()}><i className="fas fa-sync-alt me-2"></i> Renovar membresía</button>
      <button type="button" className="btn btn-gym fw-bold" onClick={abrirCrear}><i className="fas fa-cash-register me-2"></i> Cobrar / Registrar Pago</button>
    </>
  );
  const columnas = esCliente ? 7 : 8;

  return (
    <Pagina titulo="Registro de Pagos" icono="fa-money-bill-wave" sesion={sesion} ir={ir} acciones={acciones}
      ayuda="Aquí cobras y ves los pagos de las clientas. Un pago equivocado no se borra: se anula y queda en el historial.">
      <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
        <Buscador id="buscador-pagos" placeholder="Buscar por clienta, concepto o nota de venta" valor={lista.q} alCambiar={lista.buscar} />
        <FiltrosRapidos opciones={opcionesFiltro} valor={filtro} alCambiar={setFiltro} />
      </div>

      {cajaHoy ? (
        <div className="pagos-total mb-3" id="pagos-total">
          <span className="pagos-total-monto">Cobrado hoy: {soles(cajaHoy.total)}</span>
          <span className="text-muted"> · {cajaHoy.cantidad} {cajaHoy.cantidad === 1 ? 'pago' : 'pagos'}</span>
        </div>
      ) : null}

      <div className="table-container" id="admin-view">
        <table className="table table-hover align-middle">
          <thead className="table-active">
            <tr>
              <th className="d-none d-md-table-cell">ID</th><th>Cliente</th><th className="d-none d-md-table-cell">Concepto</th><th>Monto</th><th className="d-none d-md-table-cell">Método</th><th>Estado</th><th className="d-none d-md-table-cell">Fecha</th>
              {esCliente ? null : <th>Acciones</th>}
            </tr>
          </thead>
          <tbody id="tabla-pagos">
            {lista.error && !lista.datos ? <tr><td colSpan={columnas} className="text-center text-danger">{lista.error}</td></tr>
              : lista.cargando ? <tr><td colSpan={columnas} className="text-center">Cargando pagos...</td></tr>
                : !visibles.length ? (
                  <FilaVacia columnas={columnas} icono="fa-receipt"
                    texto={!lista.filas.length && !lista.q.trim() ? 'Aún no hay pagos registrados' : 'No se encontraron pagos'}
                    detalle={filtro !== 'todos' ? 'Prueba con "Todos" para ver los pagos de otros días.' : (lista.q.trim() ? 'Revisa cómo escribiste la búsqueda.' : undefined)}
                    accion={esCliente ? undefined : { texto: 'Cobrar / Registrar Pago', icono: 'fa-cash-register', onClick: abrirCrear }} />
                )
                  : visibles.map(p => {
                    const anulado = p.estado === 'Cancelado';
                    const tipoEstado = p.estado === 'Pagado' ? 'ok' : (p.estado === 'Pendiente' ? 'aviso' : (anulado ? 'error' : 'neutro'));
                    return (
                      <tr key={p.id} className={anulado ? 'text-muted' : ''}>
                        <td className="d-none d-md-table-cell">{p.id}</td>
                        <td>
                          <NombrePersona nombre={nombreDe(p)} />
                          {p.comprobante ? <div className="small text-muted">Nota de venta {p.comprobante}</div> : null}
                          <div className="small text-muted d-md-none">{p.concepto}</div>
                        </td>
                        <td className="d-none d-md-table-cell">
                          {p.concepto}
                          {anulado ? <div className="small text-danger">Anulado{p.anulado_en ? ' el ' + new Date(p.anulado_en).toLocaleDateString('es-PE') : ''}: {p.anulado_motivo || ''}</div> : null}
                        </td>
                        <td className="monto" style={anulado ? { textDecoration: 'line-through' } : undefined}>S/. {Number(p.monto).toFixed(2)}</td>
                        <td className="d-none d-md-table-cell text-muted">
                          {p.metodo_pago}{p.canal === 'En línea' ? <span title="Cobrado por la pasarela"> · En línea</span> : null}
                        </td>
                        <td>
                          <Estado tipo={tipoEstado}>{anulado ? 'Anulado' : p.estado}</Estado>
                          {anulado ? <div className="small text-danger d-md-none">{p.anulado_motivo || ''}</div> : null}
                        </td>
                        <td className="d-none d-md-table-cell">{new Date(p.fecha_pago).toLocaleDateString('es-PE', { hour: '2-digit', minute: '2-digit' })}</td>
                        {esCliente ? null : (
                          <td className="admin-action-col text-end">
                            <AccionesFila
                              acciones={[{ texto: 'Imprimir', icono: 'fa-print', titulo: 'Imprimir Nota de Venta', onClick: () => imprimirComprobante(p) }]}
                              menu={[
                                { texto: 'Editar', icono: 'fa-edit', onClick: () => abrirEditar(p), oculto: anulado },
                                { texto: 'Anular (no se borra: queda en el historial)', icono: 'fa-ban', peligro: true, onClick: () => anularPago(p), oculto: anulado }
                              ]} />
                          </td>
                        )}
                      </tr>
                    );
                  })}
          </tbody>
        </table>
        <div id="paginacion-pagos"><ControlesPagina lista={lista} /></div>
      </div>

      {/* Renovar membresía (pago + membresía en una sola operación) */}
      <Modal show={!!renovar} onHide={() => setRenovar(null)} centered id="modalRenovar">
        {renovar ? (
          <form id="formRenovar" onSubmit={confirmarRenovacion}>
            <Modal.Header closeButton>
              <Modal.Title className="fw-bold fs-5"><i className="fas fa-sync-alt me-2" style={{ color: 'var(--gf-pink)' }}></i>Renovar Membresía</Modal.Title>
            </Modal.Header>
            <Modal.Body>
              <div className="mb-3">
                <label className="form-label fw-bold" htmlFor="renovar_buscar">Clienta</label>
                <input type="text" className="form-control mb-2" id="renovar_buscar" placeholder="Buscar por DNI o nombre..." autoComplete="off"
                  value={renovar.buscar} onChange={(e) => ponerR('buscar')(e.target.value)} />
                <select className="form-select" id="renovar_cliente" required size={5} ref={selCliente} value={clienteSel} onChange={(e) => ponerR('clienteId')(e.target.value)}>
                  {filtradas.length
                    ? filtradas.map(c => <option key={c.id} value={String(c.id)}>{c.documento || 'S/D'} — {c.nombre}</option>)
                    : <option value="" disabled>Sin resultados</option>}
                </select>
              </div>
              <div className="mb-3">
                <label className="form-label fw-bold" htmlFor="renovar_plan">Membresía</label>
                <select className="form-select" id="renovar_plan" required value={renovar.planId} onChange={(e) => ponerR('planId')(e.target.value)}>
                  <option value="">Selecciona una membresía...</option>
                  {renovar.planes.map(p => (
                    <option key={p.id} value={String(p.id)}>{p.nombre} — S/ {parseFloat(p.precio_vigente ?? p.precio).toFixed(2)}{p.en_oferta ? ' (oferta)' : ''} ({p.duracion_dias} días)</option>
                  ))}
                </select>
              </div>
              <div className="mb-3">
                <Selector id="renovar_metodo" etiqueta="Método de pago" valor={renovar.metodo} alCambiar={ponerR('metodo')} opciones={METODOS} required clase="" />
                <small className="text-muted">Cobro presencial en recepción: el pago queda registrado como pagado.</small>
              </div>
              <div id="renovar_resumen" className={`alert alert-light border mb-0${resumen ? '' : ' d-none'}`}>
                {resumen && resumen.error ? <span className="text-danger">{resumen.error}</span> : null}
                {resumen && resumen.d ? (
                  <>
                    {resumen.d.membresiaActual
                      ? <div className="small text-muted mb-1">Membresía vigente: {resumen.d.membresiaActual.tipo} hasta {fmt(resumen.d.membresiaActual.vence)} (la nueva empieza después, no pierde días)</div>
                      : <div className="small text-muted mb-1">Sin membresía vigente: empieza hoy</div>}
                    <div><b>Inicia:</b> {fmt(resumen.d.inicio)} &nbsp;·&nbsp; <b>Vence:</b> {fmt(resumen.d.vencimiento)}</div>
                    <div className="fs-5 fw-bold mt-1" style={{ color: 'var(--gf-pink)' }}>Total: S/ {parseFloat(resumen.d.plan.precio).toFixed(2)}</div>
                  </>
                ) : null}
              </div>
            </Modal.Body>
            <Modal.Footer>
              <button type="button" className="btn btn-secondary" onClick={() => setRenovar(null)}>Cancelar</button>
              <button type="submit" className="btn btn-gym text-white fw-bold" id="btn-renovar" disabled={procesando || !resumenListo || !!(resumen && resumen.error)}>
                {procesando ? 'Procesando...' : 'Renovar y cobrar'}
              </button>
            </Modal.Footer>
          </form>
        ) : null}
      </Modal>

      {/* Registrar / editar pago */}
      <Modal show={!!pago} onHide={() => setPago(null)} centered id="modalPago">
        {pago ? (
          <form id="formPago" onSubmit={guardarPago}>
            <Modal.Header closeButton><Modal.Title className="fw-bold fs-5">{pago.id ? 'Editar Pago' : 'Registrar Pago'}</Modal.Title></Modal.Header>
            <Modal.Body>
              {pago.bloqueado ? (
                <div id="pago_aviso_cobrado" className="alert alert-info small py-2">
                  Pago ya cobrado: solo se pueden corregir el concepto y el comprobante. Si el monto o la clienta están mal, anúlalo y registra uno nuevo.
                </div>
              ) : null}
              <p className="small text-muted mb-2">Los campos con * son obligatorios.</p>
              <Selector id="pago_usuario" etiqueta="Cliente *" valor={pago.cliente_id} alCambiar={ponerP('cliente_id')} required disabled={pago.bloqueado} clase="mb-3"
                opciones={[{ valor: '', texto: 'Selecciona un cliente...' }, ...clientes.map(c => ({ valor: String(c.id), texto: `${c.documento ? c.documento + ' - ' : ''}${c.nombre}` }))]} />
              <Campo id="pago_concepto" etiqueta="Concepto *" valor={pago.concepto} alCambiar={ponerP('concepto')} obligatorio placeholder="Ej: Membresía Mensual - Octubre 2026" clase="mb-1" />
              <div className="d-flex flex-wrap gap-2 mb-3" aria-label="Atajos de concepto">
                {ATAJOS_CONCEPTO.map(a => (
                  <button key={a.texto} type="button" className="btn btn-sm btn-outline-secondary" onClick={() => ponerAtajo(a.valor)}>{a.texto}</button>
                ))}
              </div>
              <div className="row">
                <div className="col-md-6"><CampoNumero id="pago_monto" etiqueta="Monto (S/.) *" valor={pago.monto} alCambiar={ponerP('monto')} decimales={2} min={0} obligatorio disabled={pago.bloqueado} clase="mb-3" /></div>
                <div className="col-md-6"><Selector id="pago_metodo" etiqueta="Método de pago *" valor={pago.metodo} alCambiar={ponerP('metodo')} opciones={METODOS} required disabled={pago.bloqueado} clase="mb-3" /></div>
              </div>
              <details className="mb-2">
                <summary className="small fw-semibold text-muted mb-2">Más opciones</summary>
                <Selector id="pago_estado" etiqueta="Estado del pago (por defecto: Pagado)" valor={pago.estado} alCambiar={ponerP('estado')} opciones={['Pagado', 'Pendiente']} required disabled={pago.bloqueado} clase="mb-2" />
              </details>
              <p className="small text-muted mb-0">El número de la nota de venta se genera al guardar y lo ves al imprimir.</p>
            </Modal.Body>
            <Modal.Footer>
              <button type="button" className="btn btn-secondary" onClick={() => setPago(null)}>Cancelar</button>
              <button type="submit" className="btn btn-gym text-white fw-bold">Guardar Pago</button>
            </Modal.Footer>
          </form>
        ) : null}
      </Modal>
    </Pagina>
  );
}
