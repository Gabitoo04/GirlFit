// =============================================
// GIRL FIT - Módulo de Auditoría
// =============================================
// Pestaña 1: actividad de usuarios (bitácora) con filtros, detalle "antes / después" y exportación a CSV.
// Pestaña 2: verificación de pagos (estado, quién cobró, quién anuló y por qué) con totales y cobros en línea.
// Mismas rutas y mensajes que el módulo antiguo (frontend/panel/js/auditoria.js).
import { useCallback, useEffect, useRef, useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import Pagina from '../componentes/Pagina.jsx';
import { api, soles } from '../nucleo/api';
import { Swal, escaparHTML } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { hoyTexto } from '../nucleo/util';

// Estilos que el módulo antiguo traía dentro de su página
const ESTILOS = `
  .aud-card { border: none; border-radius: 12px; box-shadow: 0 2px 8px rgba(0,0,0,0.06); }
  .aud-card .valor { font-size: 1.5rem; font-weight: 700; }
  .aud-tabla td, .aud-tabla th { font-size: 0.88rem; }
  .aud-detalle-btn { font-size: 0.75rem; }
  .nav-tabs .nav-link.active { color: var(--gf-pink); font-weight: 700; border-bottom-color: var(--gf-pink); }
  .nav-tabs .nav-link { color: #555; }
  .fila-anulada { opacity: 0.7; }
`;

const COLOR_ACCION = {
  LOGIN: 'bg-info text-dark', LOGOUT: 'bg-secondary', LOGIN_FALLIDO: 'bg-warning text-dark', BLOQUEO: 'bg-danger',
  CREACION: 'bg-success', MODIFICACION: 'bg-primary', ELIMINACION: 'bg-danger', ANULACION: 'bg-danger',
  VENTA_TIENDA: 'bg-success', RECUPERACION: 'bg-warning text-dark', PAGO_EN_LINEA: 'bg-dark', CONGELAMIENTO: 'bg-info text-dark', CONSENTIMIENTO: 'bg-primary'
};
const COLOR_TX = { Aprobado: 'bg-success', Rechazado: 'bg-danger', Reembolsado: 'bg-warning text-dark', Pendiente: 'bg-info text-dark' };
const COLOR_ESTADO = { Pagado: 'bg-success', Pendiente: 'bg-warning text-dark', Anulado: 'bg-danger' };
const TARJETAS = {
  Pagado: { icono: 'fa-check-circle text-success', titulo: 'Cobrado' },
  Pendiente: { icono: 'fa-clock text-warning', titulo: 'Pendiente de cobro' },
  Anulado: { icono: 'fa-ban text-danger', titulo: 'Anulado' }
};

const fechaHora = (f) => f ? new Date(f).toLocaleString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-';

// Solo se mandan los filtros que tienen valor
function parametros(filtros) {
  const p = new URLSearchParams();
  for (const [clave, v] of Object.entries(filtros)) { const t = String(v).trim(); if (t) p.set(clave, t); }
  return p;
}

// Por defecto: últimos 30 días
function rango30() {
  const hoy = new Date();
  return { desde: hoyTexto(new Date(hoy.getTime() - 30 * 24 * 3600 * 1000)), hasta: hoyTexto(hoy) };
}
const FILTROS_ACTIVIDAD_VACIOS = { usuario_id: '', modulo: '', accion: '', desde: '', hasta: '', texto: '' };
const FILTROS_PAGOS_VACIOS = { desde: '', hasta: '', estado: '', metodo: '', texto: '' };

// "modulos_agregados" -> "Módulos agregados"
const NOMBRES_CAMPO = { modulos_agregados: 'Módulos agregados', modulos_quitados: 'Módulos quitados', metodo_pago: 'Método de pago', cliente_id: 'Clienta (id)', pago_id: 'Pago (id)', membresia_id: 'Membresía (id)', stock_devuelto: 'Stock devuelto' };
function nombreCampo(k) {
  if (NOMBRES_CAMPO[k]) return NOMBRES_CAMPO[k];
  const t = String(k).replace(/_/g, ' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
}
const texto = (v) => (v !== null && typeof v === 'object' ? JSON.stringify(v) : String(v));

// Listas de texto como etiquetas; objetos como texto compacto
function MostrarValor({ v }) {
  if (Array.isArray(v) && v.every(x => typeof x !== 'object')) {
    return v.length ? v.map((x, i) => <span key={i} className="badge bg-light text-dark border me-1">{String(x)}</span>) : <span className="text-muted">(ninguno)</span>;
  }
  if (v && typeof v === 'object') return <code className="text-wrap small">{JSON.stringify(v)}</code>;
  return <>{v ?? '-'}</>;
}

// Contenido de la ventana "Detalle del evento": tabla "antes / después" si son cambios, o los datos tal cual
function Detalle({ a }) {
  const det = a.detalle;
  const esCambio = (v) => v && typeof v === 'object' && 'antes' in v && 'despues' in v;
  const esObjeto = det && typeof det === 'object' && !Array.isArray(det);
  const cambios = esObjeto ? Object.entries(det).filter(([, v]) => esCambio(v)) : [];
  const otros = esObjeto ? Object.entries(det).filter(([, v]) => !esCambio(v)) : [];
  return (
    <>
      <p className="mb-2"><strong>{a.usuario || 'Sistema'}</strong> · {fechaHora(a.fecha)} · {a.accion}</p>
      <p className="text-muted">{a.descripcion}</p>
      {esObjeto ? (
        <>
          {cambios.length ? (
            <>
              <h6 className="fw-bold">Cambios</h6>
              <table className="table table-sm table-bordered">
                <thead><tr><th>Campo</th><th>Antes</th><th>Después</th></tr></thead>
                <tbody>
                  {cambios.map(([k, v]) => <tr key={k}><td>{k}</td><td className="text-danger">{texto(v.antes ?? '(vacío)')}</td><td className="text-success">{texto(v.despues ?? '(vacío)')}</td></tr>)}
                </tbody>
              </table>
            </>
          ) : null}
          {otros.length ? (
            <>
              <h6 className="fw-bold">Datos</h6>
              <table className="table table-sm">
                <tbody>
                  {otros.map(([k, v]) => <tr key={k}><td className="fw-bold" style={{ width: '30%' }}>{nombreCampo(k)}</td><td><MostrarValor v={v} /></td></tr>)}
                </tbody>
              </table>
            </>
          ) : null}
        </>
      ) : <pre className="small bg-light p-2 rounded">{typeof det === 'string' ? det : JSON.stringify(det, null, 2)}</pre>}
      <p className="small text-muted mb-0">Registro: {a.entidad || '-'}{a.entidad_id ? ' #' + a.entidad_id : ''} · IP {a.ip || '-'}</p>
    </>
  );
}

// Consulta a la pasarela de un pago en línea
async function verificarPago(id) {
  Swal.fire({ title: 'Consultando la pasarela...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    const v = await api(`/api/auditoria/pagos/${id}/verificar`);
    if (!v.aplica) return Swal.fire('Pago presencial', v.mensaje, 'info');
    const pas = v.pasarela || {};
    return Swal.fire({
      icon: v.coincide ? 'success' : 'warning',
      title: v.coincide ? 'Coincide con la pasarela' : 'Hay diferencias',
      html: `<table class="table table-sm text-start mb-2">
          <tr><th></th><th>Sistema</th><th>Pasarela${pas.modo_prueba ? ' (prueba)' : ''}</th></tr>
          <tr><td>Monto</td><td>${v.sistema ? soles(v.sistema.monto) : '-'}</td><td>${pas.monto !== undefined ? soles(pas.monto) : '-'}</td></tr>
          <tr><td>Estado</td><td>${escaparHTML(v.sistema ? (v.sistema.estado === 'Cancelado' ? 'Anulado' : v.sistema.estado) : '-')}</td><td>${escaparHTML(pas.estado || 'No encontrado')}</td></tr>
        </table>
        <div class="small text-muted">Referencia: ${escaparHTML(pas.referencia || '-')}</div>
        ${v.problemas && v.problemas.length ? `<ul class="text-start text-danger small mt-2">${v.problemas.map(p => `<li>${escaparHTML(p)}</li>`).join('')}</ul>` : ''}`
    });
  } catch (e) {
    return Swal.fire('Error', e.message, 'error');
  }
}

export default function Auditoria({ sesion, ir }) {
  const [tab, setTab] = useState('actividad');
  const [pagosAbierto, setPagosAbierto] = useState(false); // los pagos se cargan la primera vez que se abre la pestaña

  // ---------------- ACTIVIDAD ----------------
  const [opciones, setOpciones] = useState({ usuarios: [], modulos: [], acciones: [] });
  const [filAct, setFilAct] = useState(() => ({ ...FILTROS_ACTIVIDAD_VACIOS, ...rango30() }));
  const [act, setAct] = useState(null); // null = cargando
  const [falloAct, setFalloAct] = useState('');
  const [verDetalle, setVerDetalle] = useState(null);
  const paginaAct = useRef(1);
  const filActRef = useRef(filAct);
  filActRef.current = filAct;

  const cargarActividad = useCallback(async () => {
    const p = parametros(filActRef.current);
    p.set('pagina', paginaAct.current);
    try {
      setAct(await api('/api/auditoria/actividad?' + p));
      setFalloAct('');
    } catch (e) { setFalloAct(e.message || 'No se pudo cargar la actividad'); }
  }, []);

  useEffect(() => {
    cargarActividad();
    api('/api/auditoria/actividad/filtros').then(f => setOpciones({ usuarios: f.usuarios || [], modulos: f.modulos || [], acciones: f.acciones || [] }))
      .catch(e => console.error('Filtros de auditoría:', e));
  }, [cargarActividad]);

  const irAPagina = (n) => { paginaAct.current = n; cargarActividad(); };
  const poneAct = (campo) => (e) => setFilAct(f => ({ ...f, [campo]: e.target.value }));
  const filtrarActividad = (ev) => { ev.preventDefault(); irAPagina(1); };
  const limpiarActividad = () => { filActRef.current = FILTROS_ACTIVIDAD_VACIOS; setFilAct(FILTROS_ACTIVIDAD_VACIOS); irAPagina(1); };
  // Descarga directa: el navegador envía la cookie de sesión
  const exportarActividad = () => { window.location.href = '/api/auditoria/actividad/exportar?' + parametros(filAct); };

  // ---------------- PAGOS ----------------
  const [filPag, setFilPag] = useState(() => ({ ...FILTROS_PAGOS_VACIOS, ...rango30() }));
  const [pag, setPag] = useState(null); // null = sin cargar todavía
  const [falloPag, setFalloPag] = useState('');
  const [tx, setTx] = useState(null);
  const [falloTx, setFalloTx] = useState('');
  const filPagRef = useRef(filPag);
  filPagRef.current = filPag;
  const pagAbierto = useRef(false);
  pagAbierto.current = pagosAbierto;

  const cargarPagos = useCallback(async () => {
    const fil = filPagRef.current;
    // Intentos de cobro en línea (incluye rechazados y reembolsados, que no siempre generan un pago)
    api('/api/auditoria/transacciones?' + parametros({ desde: fil.desde, hasta: fil.hasta }))
      .then(f => { setTx(f); setFalloTx(''); })
      .catch(e => setFalloTx(e.message || 'No se pudieron cargar los cobros en línea'));
    try {
      setPag(await api('/api/auditoria/pagos?' + parametros(fil)));
      setFalloPag('');
    } catch (e) { setFalloPag(e.message || 'No se pudieron cargar los pagos'); }
  }, []);

  useEffect(() => { if (pagosAbierto) cargarPagos(); }, [pagosAbierto, cargarPagos]);

  const ponePag = (campo) => (e) => setFilPag(f => ({ ...f, [campo]: e.target.value }));
  const filtrarPagos = (ev) => { ev.preventDefault(); cargarPagos(); };
  const limpiarPagos = () => { filPagRef.current = FILTROS_PAGOS_VACIOS; setFilPag(FILTROS_PAGOS_VACIOS); cargarPagos(); };

  const abrirTab = (t) => { setTab(t); if (t === 'pagos') setPagosAbierto(true); };

  // Tiempo real: la bitácora y los pagos cambian con casi cualquier operación del sistema
  useTiempoReal(['cuentas', 'productos', 'sedes', 'entrenadoras', 'espacios', 'clases', 'equipos', 'personal'], () => {
    cargarActividad();
    if (pagAbierto.current) cargarPagos();
  });

  // ---------------- Dibujo ----------------
  const est = pag ? Object.fromEntries(pag.resumen.porEstado.map(e => [e.estado, e])) : {};
  const filasResumen = (lista, clave) => (lista.length === 0
    ? <tr><td colSpan={3} className="text-muted text-center">Sin cobros</td></tr>
    : lista.map((r, i) => <tr key={i}><td>{r[clave]}</td><td className="text-end">{r.cantidad}</td><td className="text-end fw-bold">{soles(r.total)}</td></tr>));

  const desde = act ? (act.total === 0 ? 0 : (act.pagina - 1) * act.porPagina + 1) : 0;
  const hasta = act ? Math.min(act.pagina * act.porPagina, act.total) : 0;

  return (
    <Pagina titulo="Auditoría" icono="fa-shield-alt" sesion={sesion} ir={ir}>
      <style>{ESTILOS}</style>
      <ul className="nav nav-tabs mb-3" role="tablist">
        <li className="nav-item"><button className={`nav-link${tab === 'actividad' ? ' active' : ''}`} type="button" id="btn-tab-actividad" onClick={() => abrirTab('actividad')}><i className="fas fa-user-clock me-2"></i>Actividad de usuarios</button></li>
        <li className="nav-item"><button className={`nav-link${tab === 'pagos' ? ' active' : ''}`} type="button" id="btn-tab-pagos" onClick={() => abrirTab('pagos')}><i className="fas fa-search-dollar me-2"></i>Verificación de pagos</button></li>
      </ul>

      <div className="tab-content">
        {/* ================= ACTIVIDAD ================= */}
        <div className={tab === 'actividad' ? '' : 'd-none'} id="tab-actividad">
          <div className="table-container mb-3">
            <form id="formFiltrosActividad" className="row g-2 align-items-end" onSubmit={filtrarActividad}>
              <div className="col-md-2"><label className="form-label small fw-bold">Usuario</label>
                <select className="form-select form-select-sm" id="act_usuario" value={filAct.usuario_id} onChange={poneAct('usuario_id')}>
                  <option value="">Todos</option>
                  {opciones.usuarios.map(u => <option key={u.id} value={u.id}>{u.nombre}</option>)}
                </select></div>
              <div className="col-md-2"><label className="form-label small fw-bold">Módulo</label>
                <select className="form-select form-select-sm" id="act_modulo" value={filAct.modulo} onChange={poneAct('modulo')}>
                  <option value="">Todos</option>
                  {opciones.modulos.map(m => <option key={m} value={m}>{m}</option>)}
                </select></div>
              <div className="col-md-2"><label className="form-label small fw-bold">Acción</label>
                <select className="form-select form-select-sm" id="act_accion" value={filAct.accion} onChange={poneAct('accion')}>
                  <option value="">Todas</option>
                  {opciones.acciones.map(a => <option key={a} value={a}>{a}</option>)}
                </select></div>
              <div className="col-md-2"><label className="form-label small fw-bold">Desde</label><input type="date" className="form-control form-control-sm" id="act_desde" value={filAct.desde} onChange={poneAct('desde')} /></div>
              <div className="col-md-2"><label className="form-label small fw-bold">Hasta</label><input type="date" className="form-control form-control-sm" id="act_hasta" value={filAct.hasta} onChange={poneAct('hasta')} /></div>
              <div className="col-md-2"><label className="form-label small fw-bold">Texto</label><input type="text" className="form-control form-control-sm" id="act_texto" placeholder="Buscar..." value={filAct.texto} onChange={poneAct('texto')} /></div>
              <div className="col-12 d-flex gap-2 mt-2">
                <button type="submit" className="btn btn-gym btn-sm fw-bold"><i className="fas fa-filter me-1"></i> Filtrar</button>
                <button type="button" className="btn btn-outline-secondary btn-sm" id="btn-limpiar-actividad" onClick={limpiarActividad}>Limpiar</button>
                <button type="button" className="btn btn-outline-success btn-sm ms-auto" id="btn-exportar-actividad" onClick={exportarActividad}><i className="fas fa-file-csv me-1"></i> Exportar a Excel (CSV)</button>
              </div>
            </form>
          </div>
          <div className="table-container">
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0 aud-tabla">
                <thead className="table-active">
                  <tr><th>Fecha y hora</th><th>Usuario</th><th>Módulo</th><th>Acción</th><th>Descripción</th><th>IP</th><th></th></tr>
                </thead>
                <tbody id="tabla-actividad">
                  {falloAct ? <tr><td colSpan={7} className="text-center text-danger py-4">{falloAct}</td></tr>
                    : act === null ? <tr><td colSpan={7} className="text-center py-4">Cargando...</td></tr>
                      : act.filas.length === 0 ? <tr><td colSpan={7} className="text-center text-muted py-4">No hay actividad con esos filtros</td></tr>
                        : act.filas.map((a, i) => (
                          <tr key={a.id ?? i}>
                            <td className="text-nowrap">{fechaHora(a.fecha)}</td>
                            <td><strong>{a.usuario || 'Sistema'}</strong>{a.perfil ? <div className="small text-muted">{a.perfil}</div> : null}</td>
                            <td>{a.modulo ? <span className="badge bg-light text-dark border">{a.modulo}</span> : '-'}</td>
                            <td><span className={`badge ${COLOR_ACCION[a.accion] || 'bg-secondary'}`}>{a.accion}</span></td>
                            <td>{a.descripcion}</td>
                            <td className="small text-muted">{a.ip || '-'}</td>
                            <td>{a.detalle ? <button type="button" className="btn btn-outline-secondary btn-sm aud-detalle-btn" onClick={() => setVerDetalle(a)}><i className="fas fa-eye"></i> Detalle</button> : null}</td>
                          </tr>
                        ))}
                </tbody>
              </table>
            </div>
            <div className="d-flex justify-content-between align-items-center mt-3">
              <small className="text-muted" id="act_info">{act && !falloAct ? `${desde}–${hasta} de ${act.total} eventos` : ''}</small>
              <div className="btn-group btn-group-sm">
                <button type="button" className="btn btn-outline-secondary" id="act_anterior" disabled={!act || act.pagina <= 1} onClick={() => irAPagina(paginaAct.current - 1)}><i className="fas fa-chevron-left"></i> Anterior</button>
                <button type="button" className="btn btn-outline-secondary" id="act_siguiente" disabled={!act || hasta >= act.total} onClick={() => irAPagina(paginaAct.current + 1)}>Siguiente <i className="fas fa-chevron-right"></i></button>
              </div>
            </div>
          </div>
        </div>

        {/* ================= PAGOS ================= */}
        <div className={tab === 'pagos' ? '' : 'd-none'} id="tab-pagos">
          <div className="table-container mb-3">
            <form id="formFiltrosPagos" className="row g-2 align-items-end" onSubmit={filtrarPagos}>
              <div className="col-md-2"><label className="form-label small fw-bold">Desde</label><input type="date" className="form-control form-control-sm" id="pag_desde" value={filPag.desde} onChange={ponePag('desde')} /></div>
              <div className="col-md-2"><label className="form-label small fw-bold">Hasta</label><input type="date" className="form-control form-control-sm" id="pag_hasta" value={filPag.hasta} onChange={ponePag('hasta')} /></div>
              <div className="col-md-2"><label className="form-label small fw-bold">Estado</label>
                <select className="form-select form-select-sm" id="pag_estado" value={filPag.estado} onChange={ponePag('estado')}><option value="">Todos</option><option>Pagado</option><option>Pendiente</option><option>Anulado</option></select></div>
              <div className="col-md-2"><label className="form-label small fw-bold">Método</label>
                <select className="form-select form-select-sm" id="pag_metodo" value={filPag.metodo} onChange={ponePag('metodo')}><option value="">Todos</option><option>Efectivo</option><option>Yape</option><option>Plin</option><option value="Tarjeta">Tarjeta (POS)</option><option>Transferencia</option></select></div>
              <div className="col-md-2"><label className="form-label small fw-bold">Clienta / DNI / NV</label><input type="text" className="form-control form-control-sm" id="pag_texto" placeholder="Buscar..." value={filPag.texto} onChange={ponePag('texto')} /></div>
              <div className="col-md-2 d-flex gap-2">
                <button type="submit" className="btn btn-gym btn-sm fw-bold flex-grow-1"><i className="fas fa-filter me-1"></i> Filtrar</button>
                <button type="button" className="btn btn-outline-secondary btn-sm" id="btn-limpiar-pagos" onClick={limpiarPagos}>Limpiar</button>
              </div>
            </form>
          </div>

          <div className="row g-3 mb-3" id="pag_tarjetas">
            {pag ? ['Pagado', 'Pendiente', 'Anulado'].map(nombre => {
              const e = est[nombre] || { cantidad: 0, total: 0 };
              return (
                <div className="col-md-4" key={nombre}><div className="card aud-card p-3">
                  <div className="d-flex justify-content-between"><span className="text-muted small fw-bold text-uppercase">{TARJETAS[nombre].titulo}</span><i className={`fas ${TARJETAS[nombre].icono} fa-lg`}></i></div>
                  <div className="valor">{soles(e.total)}</div><div className="small text-muted">{e.cantidad} pago(s)</div></div></div>
              );
            }) : null}
          </div>

          <div className="row g-3 mb-3">
            <div className="col-md-6">
              <div className="table-container h-100">
                <h6 className="fw-bold mb-2"><i className="fas fa-wallet me-2"></i>Cobrado por método</h6>
                <table className="table table-sm mb-0 aud-tabla"><thead><tr><th>Método</th><th className="text-end">Pagos</th><th className="text-end">Total</th></tr></thead><tbody id="pag_por_metodo">{pag ? filasResumen(pag.resumen.porMetodo, 'metodo') : null}</tbody></table>
              </div>
            </div>
            <div className="col-md-6">
              <div className="table-container h-100">
                <h6 className="fw-bold mb-2"><i className="fas fa-user-tie me-2"></i>Cobrado por usuario del staff</h6>
                <table className="table table-sm mb-0 aud-tabla"><thead><tr><th>Usuario</th><th className="text-end">Pagos</th><th className="text-end">Total</th></tr></thead><tbody id="pag_por_usuario">{pag ? filasResumen(pag.resumen.porUsuario, 'usuario') : null}</tbody></table>
              </div>
            </div>
          </div>

          <div className="table-container">
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0 aud-tabla">
                <thead className="table-active">
                  <tr><th>Fecha</th><th>NV</th><th>Clienta</th><th>Tipo</th><th>Concepto</th><th>Método</th><th className="text-end">Monto</th><th>Estado</th><th>Registró</th><th>Anulación</th></tr>
                </thead>
                <tbody id="tabla-pagos-auditoria">
                  {falloPag ? <tr><td colSpan={10} className="text-center text-danger py-4">{falloPag}</td></tr>
                    : !pagosAbierto ? <tr><td colSpan={10} className="text-center py-4">Abre esta pestaña para cargar los pagos</td></tr>
                      : pag === null ? <tr><td colSpan={10} className="text-center py-4">Cargando...</td></tr>
                        : pag.filas.length === 0 ? <tr><td colSpan={10} className="text-center text-muted py-4">No hay pagos con esos filtros</td></tr>
                          : pag.filas.map(p => (
                            <tr key={p.id} className={p.estado === 'Anulado' ? 'fila-anulada' : ''}>
                              <td className="text-nowrap">{fechaHora(p.fecha_pago)}</td>
                              <td className="text-nowrap">{p.comprobante || '-'}</td>
                              <td><strong>{p.cliente}</strong><div className="small text-muted">{p.documento || 'S/D'}</div></td>
                              <td>{p.tipo}</td>
                              <td>{p.concepto}</td>
                              <td>{p.metodo_pago || '-'}{p.canal === 'En línea' ? (
                                <>
                                  {' '}<span className="badge bg-dark">En línea</span>
                                  <div><button type="button" className="btn btn-link btn-sm p-0" onClick={() => verificarPago(Number(p.id))}><i className="fas fa-check-double"></i> Verificar</button></div>
                                </>
                              ) : null}</td>
                              <td className="text-end fw-bold" style={p.estado === 'Anulado' ? { textDecoration: 'line-through' } : undefined}>{soles(p.monto)}</td>
                              <td><span className={`badge ${COLOR_ESTADO[p.estado] || 'bg-secondary'}`}>{p.estado}</span></td>
                              <td>{p.registrado_por ? p.registrado_por : <span className="text-muted small">Sin registro</span>}</td>
                              <td className="small">{p.estado === 'Anulado'
                                ? <><strong>{p.anulado_por || '?'}</strong> · {fechaHora(p.anulado_en)}<div className="text-danger">{p.anulado_motivo || ''}</div></>
                                : '-'}</td>
                            </tr>
                          ))}
                </tbody>
              </table>
            </div>
            <small className="text-muted d-block mt-2">Los pagos registrados antes de activar la auditoría aparecen como "Sin registro" en la columna "Registró".</small>
          </div>

          <div className="table-container mt-3">
            <h6 className="fw-bold mb-2"><i className="fas fa-globe me-2"></i>Cobros en línea (pasarela)</h6>
            <div className="table-responsive">
              <table className="table table-sm table-hover align-middle mb-0 aud-tabla">
                <thead className="table-active">
                  <tr><th>Fecha</th><th>Concepto</th><th>Medio</th><th className="text-end">Monto</th><th>Resultado</th><th>Respuesta / referencia</th><th>NV</th><th>Usuario</th></tr>
                </thead>
                <tbody id="tabla-transacciones">
                  {falloTx ? <tr><td colSpan={8} className="text-center text-danger py-3">{falloTx}</td></tr>
                    : tx === null ? <tr><td colSpan={8} className="text-center py-3">Cargando...</td></tr>
                      : !tx.length ? <tr><td colSpan={8} className="text-center text-muted py-3">Sin cobros en línea en ese rango</td></tr>
                        : tx.map((t, i) => (
                          <tr key={t.id ?? i}>
                            <td className="text-nowrap">{fechaHora(t.creado_en)}</td>
                            <td>{t.concepto}{t.modo_prueba ? <> <span className="badge bg-warning text-dark">PRUEBA</span></> : null}</td>
                            <td className="text-nowrap">{t.tarjeta_marca || t.metodo} •••• {t.tarjeta_ultimos4 || ''}</td>
                            <td className="text-end fw-bold">{soles(t.monto)}</td>
                            <td><span className={`badge ${COLOR_TX[t.estado] || 'bg-secondary'}`}>{t.estado}</span></td>
                            <td className="small">{t.mensaje || ''}<div className="text-muted">{t.referencia || ''}</div></td>
                            <td className="text-nowrap">{t.comprobante || '-'}</td>
                            <td>{t.usuario || '-'}</td>
                          </tr>
                        ))}
                </tbody>
              </table>
            </div>
            <small className="text-muted d-block mt-2">Cada intento queda registrado, también los rechazados. "Reembolsado" = anulado o devuelto automáticamente porque no se pudo registrar. "Pendiente" = Mercado Pago lo está revisando; se registra solo cuando lo aprueba.</small>
          </div>
        </div>
      </div>

      {/* Detalle de un evento */}
      <Modal show={!!verDetalle} onHide={() => setVerDetalle(null)} size="lg" centered>
        <Modal.Header closeButton><Modal.Title className="fw-bold fs-5"><i className="fas fa-search me-2"></i>Detalle del evento</Modal.Title></Modal.Header>
        <Modal.Body id="detalle_cuerpo">{verDetalle ? <Detalle a={verDetalle} /> : null}</Modal.Body>
      </Modal>
    </Pagina>
  );
}
