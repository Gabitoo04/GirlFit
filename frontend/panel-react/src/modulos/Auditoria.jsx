// =============================================
// GIRL FIT - Módulo de Auditoría
// =============================================
// Pestaña 1: actividad de usuarios (bitácora) con filtros, detalle "antes / después" y exportación a CSV.
// Pestaña 2: verificación de pagos (estado, quién cobró, quién anuló y por qué) con totales y cobros en línea.
// Mismas rutas y mensajes que el módulo antiguo (frontend/panel/js/auditoria.js).
import { useCallback, useEffect, useRef, useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import Pagina from '../componentes/Pagina.jsx';
import { Buscador, Estado, FilaVacia, FiltrosRapidos, NombrePersona, FilasCargando } from '../componentes/Ui.jsx';
import { api, soles } from '../nucleo/api';
import { Swal, escaparHTML } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { hoyTexto } from '../nucleo/util';
import { ControlesPagina, usePaginaLocal } from '../componentes/Paginado.jsx';
import { EtiquetaMedio, EtiquetaTipo, MEDIOS } from '../componentes/Medio.jsx';
import { rangoFecha } from '../nucleo/fechas';

// Un pago en partes aparece al filtrar por cualquiera de sus medios (detalle: "Yape S/ 50.00 + Efectivo S/ 50.00")
const PARTES_DEL_MEDIO = { Efectivo: /Efectivo/, POS: /Tarjeta/, 'Yape/Plin': /Yape|Plin|Transferencia/ };
const filtroMedioEnPartes = (detalle, medio) => !!(PARTES_DEL_MEDIO[medio] && PARTES_DEL_MEDIO[medio].test(detalle || ''));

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

// Cómo se muestra cada código del sistema: texto en español y color del <Estado>
const ACCIONES = {
  LOGIN: ['Inicio de sesión', 'neutro'], LOGOUT: ['Cierre de sesión', 'neutro'], LOGIN_FALLIDO: ['Intento fallido de ingreso', 'aviso'],
  BLOQUEO: ['Cuenta bloqueada', 'error'], CREACION: ['Se creó', 'ok'], MODIFICACION: ['Se modificó', 'neutro'], ELIMINACION: ['Se eliminó', 'error'],
  ANULACION: ['Se anuló', 'error'], VENTA_TIENDA: ['Venta de tienda', 'ok'], RECUPERACION: ['Recuperación de contraseña', 'aviso'],
  PAGO_EN_LINEA: ['Pago en línea', 'neutro'], CONGELAMIENTO: ['Congelamiento', 'neutro'], CONSENTIMIENTO: ['Consentimiento', 'neutro']
};
const MODULOS = {
  auth: 'Acceso al sistema', asistencias: 'Asistencias', caja: 'Cierre de caja', carrusel: 'Carrusel', clases: 'Clases', clientes: 'Clientas',
  configuracion: 'Configuración', gestion_tienda: 'Gestión de tienda', inscripcion: 'Inscripción', membresias: 'Membresías', pagos: 'Pagos',
  perfiles: 'Perfiles', productos: 'Productos', reclamaciones: 'Reclamaciones', reportes: 'Reportes', rutinas: 'Rutinas', usuarios: 'Usuarios',
  sedes: 'Sedes', entrenadoras: 'Entrenadoras', espacios: 'Espacios', equipos: 'Equipos', personal: 'Personal', cuentas: 'Cuentas'
};
const humanizar = (c) => { const t = String(c || '').toLowerCase().replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); };
const nombreAccion = (c) => (ACCIONES[c] ? ACCIONES[c][0] : humanizar(c));
const nombreModulo = (m) => MODULOS[m] || humanizar(m);
const TIPO_TX = { Aprobado: 'ok', Rechazado: 'error', Reembolsado: 'aviso', Pendiente: 'aviso' };
const TIPO_ESTADO = { Pagado: 'ok', Pendiente: 'aviso', Anulado: 'error' };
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
// Períodos rápidos (Hoy, 7 días, 30 días) para las fechas Desde/Hasta
const dias = (n) => { const h = new Date(); return { desde: hoyTexto(new Date(h.getFullYear(), h.getMonth(), h.getDate() - (n - 1))), hasta: hoyTexto(h) }; };
const PERIODOS = [{ id: '1', texto: 'Hoy' }, { id: '7', texto: '7 días' }, { id: '30', texto: '30 días' }];
const periodoActual = (f) => (PERIODOS.find(p => { const r = dias(Number(p.id)); return f.desde === r.desde && f.hasta === r.hasta; }) || {}).id || '';

// Filtros de un toque por tipo de evento (prototipo de Claude Design): usan los mismos filtros de módulo y acción
const TIPOS_RAPIDOS = [
  { id: 'todo', texto: 'Todo', modulo: '', accion: '' }, { id: 'pagos', texto: 'Pagos', modulo: 'pagos', accion: '' },
  { id: 'caja', texto: 'Caja', modulo: 'caja', accion: '' }, { id: 'productos', texto: 'Productos y precios', modulo: 'productos', accion: '' },
  { id: 'accesos', texto: 'Accesos al sistema', modulo: 'auth', accion: '' }, { id: 'anulaciones', texto: 'Anulaciones', modulo: '', accion: 'ANULACION' }
];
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
      <p className="mb-2"><strong>{a.usuario || 'Sistema'}</strong> · {fechaHora(a.fecha)} · {nombreAccion(a.accion)}</p>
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

  // Los filtros se aplican al cambiarlos (el texto espera un instante para no consultar en cada letra)
  useEffect(() => {
    const t = setTimeout(() => { paginaAct.current = 1; cargarActividad(); }, 250);
    return () => clearTimeout(t);
  }, [filAct, cargarActividad]);
  useEffect(() => {
    api('/api/auditoria/actividad/filtros').then(f => setOpciones({ usuarios: f.usuarios || [], modulos: f.modulos || [], acciones: f.acciones || [] }))
      .catch(e => console.error('Filtros de auditoría:', e));
  }, []);

  const irAPagina = (n) => { paginaAct.current = n; cargarActividad(); };
  const poneAct = (campo) => (e) => setFilAct(f => ({ ...f, [campo]: e.target.value }));
  const filtrarActividad = (ev) => { ev.preventDefault(); irAPagina(1); };
  const limpiarActividad = () => setFilAct(FILTROS_ACTIVIDAD_VACIOS);
  const periodoAct = (id) => setFilAct(f => ({ ...f, ...dias(Number(id)) }));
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

  // Igual que en la actividad: se aplica al cambiar un filtro
  useEffect(() => {
    if (!pagosAbierto) return undefined;
    const t = setTimeout(cargarPagos, 250);
    return () => clearTimeout(t);
  }, [pagosAbierto, filPag, cargarPagos]);

  const ponePag = (campo) => (e) => setFilPag(f => ({ ...f, [campo]: e.target.value }));
  const filtrarPagos = (ev) => { ev.preventDefault(); cargarPagos(); };
  const limpiarPagos = () => setFilPag(FILTROS_PAGOS_VACIOS);
  const periodoPag = (id) => setFilPag(f => ({ ...f, ...dias(Number(id)) }));

  // ---------------- MONITOR DE CAJA ----------------
  const [filCaja, setFilCaja] = useState(() => dias(1)); // por defecto, hoy
  const [filtroMedio, setFiltroMedio] = useState('Todos');
  const [filtroTipo, setFiltroTipo] = useState('Todos');
  const [cajaMon, setCajaMon] = useState(null);
  const [falloCaja, setFalloCaja] = useState('');
  const [cajaAbierto, setCajaAbierto] = useState(false);
  const filCajaRef = useRef(filCaja);
  filCajaRef.current = filCaja;
  const cajaAbiertoRef = useRef(false);
  cajaAbiertoRef.current = cajaAbierto;
  const cargarCaja = useCallback(async () => {
    try { setCajaMon(await api('/api/auditoria/caja?' + parametros(filCajaRef.current))); setFalloCaja(''); }
    catch (e) { setFalloCaja(e.message || 'No se pudo cargar la caja'); }
  }, []);
  useEffect(() => {
    if (!cajaAbierto) return undefined;
    const t = setTimeout(cargarCaja, 250);
    return () => clearTimeout(t);
  }, [cajaAbierto, filCaja, cargarCaja]);
  const periodoCaja = (id) => setFilCaja(dias(Number(id)));

  const abrirTab = (t) => { setTab(t); if (t === 'pagos') setPagosAbierto(true); if (t === 'caja') setCajaAbierto(true); };

  // Tiempo real: la bitácora y los pagos cambian con casi cualquier operación del sistema
  useTiempoReal(['cuentas', 'productos', 'sedes', 'entrenadoras', 'espacios', 'clases', 'equipos', 'personal', 'caja'], () => {
    cargarActividad();
    if (pagAbierto.current) cargarPagos();
    if (cajaAbiertoRef.current) cargarCaja();
  });

  // ---------------- Dibujo ----------------
  const est = pag ? Object.fromEntries(pag.resumen.porEstado.map(e => [e.estado, e])) : {};
  const filasResumen = (lista, clave) => (lista.length === 0
    ? <tr><td colSpan={3} className="text-muted text-center">Sin cobros</td></tr>
    : lista.map((r, i) => <tr key={i}><td>{r[clave]}</td><td className="text-end">{r.cantidad}</td><td className="text-end fw-bold">{soles(r.total)}</td></tr>));

  const desde = act ? (act.total === 0 ? 0 : (act.pagina - 1) * act.porPagina + 1) : 0;
  const hasta = act ? Math.min(act.pagina * act.porPagina, act.total) : 0;

  const pagTx = usePaginaLocal(tx);
  const pagPagos = usePaginaLocal(pag ? pag.filas : null);
  const movFiltrados = cajaMon ? cajaMon.movimientos.filter(m =>
    (filtroMedio === 'Todos' || m.medio === filtroMedio || (m.medio === 'En partes' && filtroMedioEnPartes(m.metodo_pago, filtroMedio))) &&
    (filtroTipo === 'Todos' || (filtroTipo === 'Anulados' ? /nulado/.test(m.tipo) : m.tipo === filtroTipo))) : null;
  const pagMov = usePaginaLocal(movFiltrados);
  const pagCierres = usePaginaLocal(cajaMon ? cajaMon.cierres : null);
  const rc = cajaMon ? cajaMon.resumen : null;
  return (
    <Pagina titulo="Auditoría" icono="fa-shield-alt" sesion={sesion} ir={ir}
      ayuda="Quién hizo qué y cuándo en el sistema, la revisión de los pagos cobrados y el movimiento de la caja."
      acciones={tab === 'actividad' ? <button type="button" className="btn btn-outline-success fw-bold" id="btn-exportar-actividad" onClick={exportarActividad}><i className="fas fa-file-csv me-2"></i>Exportar a Excel (CSV)</button> : null}>
      <style>{ESTILOS}</style>
      <ul className="nav nav-tabs mb-3" role="tablist">
        <li className="nav-item"><button className={`nav-link${tab === 'actividad' ? ' active' : ''}`} type="button" id="btn-tab-actividad" onClick={() => abrirTab('actividad')}><i className="fas fa-user-clock me-2"></i>Actividad de usuarios</button></li>
        <li className="nav-item"><button className={`nav-link${tab === 'pagos' ? ' active' : ''}`} type="button" id="btn-tab-pagos" onClick={() => abrirTab('pagos')}><i className="fas fa-search-dollar me-2"></i>Verificación de pagos</button></li>
        <li className="nav-item"><button className={`nav-link${tab === 'caja' ? ' active' : ''}`} type="button" id="btn-tab-caja" onClick={() => abrirTab('caja')}><i className="fas fa-cash-register me-2"></i>Monitor de caja</button></li>
      </ul>

      <div className="tab-content">
        {/* ================= ACTIVIDAD ================= */}
        <div className={tab === 'actividad' ? '' : 'd-none'} id="tab-actividad">
          <div className="table-container mb-3">
            <form id="formFiltrosActividad" className="row g-2 align-items-end" onSubmit={filtrarActividad}>
              <div className="col-12"><FiltrosRapidos opciones={PERIODOS} valor={periodoActual(filAct)} alCambiar={periodoAct} /></div>
              <div className="col-12" id="act_tipos">
                <FiltrosRapidos opciones={TIPOS_RAPIDOS.map(t => ({ id: t.id, texto: t.texto }))}
                  valor={(TIPOS_RAPIDOS.find(t => t.modulo === filAct.modulo && t.accion === filAct.accion) || { id: '' }).id}
                  alCambiar={(id) => { const t = TIPOS_RAPIDOS.find(x => x.id === id); setFilAct(f => ({ ...f, modulo: t.modulo, accion: t.accion })); }} />
              </div>
              <div className="col-md-4"><label className="form-label small fw-bold" htmlFor="act_usuario">Usuario</label>
                <select className="form-select form-select-sm" id="act_usuario" value={filAct.usuario_id} onChange={poneAct('usuario_id')}>
                  <option value="">Todos</option>
                  {opciones.usuarios.map(u => <option key={u.id} value={u.id}>{u.nombre}</option>)}
                </select></div>
              <div className="col-6 col-md-3"><label className="form-label small fw-bold" htmlFor="act_desde">Desde</label><input type="date" {...rangoFecha('filtro')} className="form-control form-control-sm" id="act_desde" value={filAct.desde} onChange={poneAct('desde')} /></div>
              <div className="col-6 col-md-3"><label className="form-label small fw-bold" htmlFor="act_hasta">Hasta</label><input type="date" {...rangoFecha('filtro')} className="form-control form-control-sm" id="act_hasta" value={filAct.hasta} onChange={poneAct('hasta')} /></div>
              <div className="col-12 col-md-2"><button type="button" className="btn btn-outline-secondary btn-sm w-100" id="btn-limpiar-actividad" onClick={limpiarActividad}>Limpiar filtros</button></div>
              <div className="col-12">
                <details>
                  <summary className="small fw-semibold text-muted">Más filtros</summary>
                  <div className="row g-2 mt-1">
                    <div className="col-md-4"><label className="form-label small fw-bold" htmlFor="act_modulo">Módulo</label>
                      <select className="form-select form-select-sm" id="act_modulo" value={filAct.modulo} onChange={poneAct('modulo')}>
                        <option value="">Todos</option>
                        {opciones.modulos.map(m => <option key={m} value={m}>{nombreModulo(m)}</option>)}
                      </select></div>
                    <div className="col-md-4"><label className="form-label small fw-bold" htmlFor="act_accion">Qué se hizo</label>
                      <select className="form-select form-select-sm" id="act_accion" value={filAct.accion} onChange={poneAct('accion')}>
                        <option value="">Todo</option>
                        {opciones.acciones.map(a => <option key={a} value={a}>{nombreAccion(a)}</option>)}
                      </select></div>
                    <div className="col-md-4"><label className="form-label small fw-bold" htmlFor="act_texto">Texto</label>
                      <Buscador id="act_texto" placeholder="Buscar en la descripción" valor={filAct.texto} alCambiar={(v) => setFilAct(f => ({ ...f, texto: v }))} ancho={420} /></div>
                  </div>
                </details>
              </div>
            </form>
          </div>
          <div className="table-container">
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0 aud-tabla">
                <thead className="table-active">
                  <tr><th>Fecha y hora</th><th>Usuario</th><th className="d-none d-md-table-cell">Módulo</th><th>Qué se hizo</th><th>Descripción</th><th></th></tr>
                </thead>
                <tbody id="tabla-actividad">
                  {falloAct ? <tr><td colSpan={6} className="text-center text-danger py-4">{falloAct}</td></tr>
                    : act === null ? <FilasCargando columnas={6} />
                      : act.filas.length === 0 ? <FilaVacia columnas={6} icono="fa-search" texto="No hay actividad con esos filtros" detalle="Prueba con otro rango de fechas o quita algún filtro." />
                        : act.filas.map((a, i) => (
                          <tr key={a.id ?? i}>
                            <td className="text-nowrap">{fechaHora(a.fecha)}</td>
                            <td><strong>{a.usuario || 'Sistema'}</strong>{a.perfil ? <div className="small text-muted">{a.perfil}</div> : null}</td>
                            <td className="d-none d-md-table-cell">{a.modulo ? nombreModulo(a.modulo) : '-'}</td>
                            <td><Estado tipo={(ACCIONES[a.accion] || [])[1] || 'neutro'}>{nombreAccion(a.accion)}</Estado></td>
                            <td>{a.descripcion}</td>
                            <td className="text-end"><button type="button" className="btn btn-outline-secondary btn-sm aud-detalle-btn" onClick={() => setVerDetalle(a)}><i className="fas fa-eye me-1"></i>Ver detalle</button></td>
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
          <p className="text-muted small mb-2">Revisa cada pago: quién lo cobró, con qué método y, si se anuló, quién lo hizo y por qué.</p>
          <div className="table-container mb-3">
            <form id="formFiltrosPagos" className="row g-2 align-items-end" onSubmit={filtrarPagos}>
              <div className="col-12"><FiltrosRapidos opciones={PERIODOS} valor={periodoActual(filPag)} alCambiar={periodoPag} /></div>
              <div className="col-6 col-md-2"><label className="form-label small fw-bold" htmlFor="pag_desde">Desde</label><input type="date" {...rangoFecha('filtro')} className="form-control form-control-sm" id="pag_desde" value={filPag.desde} onChange={ponePag('desde')} /></div>
              <div className="col-6 col-md-2"><label className="form-label small fw-bold" htmlFor="pag_hasta">Hasta</label><input type="date" {...rangoFecha('filtro')} className="form-control form-control-sm" id="pag_hasta" value={filPag.hasta} onChange={ponePag('hasta')} /></div>
              <div className="col-md-2"><label className="form-label small fw-bold" htmlFor="pag_estado">Estado</label>
                <select className="form-select form-select-sm" id="pag_estado" value={filPag.estado} onChange={ponePag('estado')}><option value="">Todos</option><option>Pagado</option><option>Pendiente</option><option>Anulado</option></select></div>
              <div className="col-md-2"><label className="form-label small fw-bold" htmlFor="pag_metodo">Método de pago</label>
                <select className="form-select form-select-sm" id="pag_metodo" value={filPag.metodo} onChange={ponePag('metodo')}><option value="">Todos</option><option>Efectivo</option><option>Yape</option><option>Plin</option><option value="Tarjeta">Tarjeta (POS)</option><option>Transferencia</option></select></div>
              <div className="col-md-3"><label className="form-label small fw-bold" htmlFor="pag_texto">Buscar</label>
                <Buscador id="pag_texto" placeholder="Nombre, DNI o N.º de venta" valor={filPag.texto} alCambiar={(v) => setFilPag(f => ({ ...f, texto: v }))} ancho={420} /></div>
              <div className="col-md-1"><button type="button" className="btn btn-outline-secondary btn-sm w-100" id="btn-limpiar-pagos" onClick={limpiarPagos}>Limpiar</button></div>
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
                  <tr><th>Fecha</th><th className="d-none d-lg-table-cell">N.º venta</th><th>Clienta</th><th className="d-none d-lg-table-cell">Tipo</th><th className="d-none d-md-table-cell">Concepto</th><th>Método</th><th className="text-end">Monto</th><th>Estado</th><th className="d-none d-lg-table-cell">Registró</th><th>Anulación</th></tr>
                </thead>
                <tbody id="tabla-pagos-auditoria">
                  {falloPag ? <tr><td colSpan={10} className="text-center text-danger py-4">{falloPag}</td></tr>
                    : !pagosAbierto ? <tr><td colSpan={10} className="text-center py-4">Abre esta pestaña para cargar los pagos</td></tr>
                      : pag === null ? <FilasCargando columnas={10} />
                        : pag.filas.length === 0 ? <FilaVacia columnas={10} icono="fa-search-dollar" texto="No hay pagos con esos filtros" detalle="Prueba con otro rango de fechas o quita algún filtro." />
                          : pagPagos.filas.map(p => (
                            <tr key={p.id} className={p.estado === 'Anulado' ? 'fila-anulada' : ''}>
                              <td className="text-nowrap">{fechaHora(p.fecha_pago)}</td>
                              <td className="text-nowrap d-none d-lg-table-cell">{p.comprobante || '-'}</td>
                              <td><NombrePersona nombre={p.cliente} /><div className="small text-muted">{p.documento || 'S/D'}</div></td>
                              <td className="d-none d-lg-table-cell">{p.tipo}</td>
                              <td className="d-none d-md-table-cell">{p.concepto}</td>
                              <td>{p.metodo_pago || '-'}{p.canal === 'En línea' ? (
                                <>
                                  {' '}<Estado tipo="neutro">En línea</Estado>
                                  <div><button type="button" className="btn btn-link btn-sm p-0" onClick={() => verificarPago(Number(p.id))}><i className="fas fa-check-double"></i> Verificar</button></div>
                                </>
                              ) : null}</td>
                              <td className="text-end monto" style={p.estado === 'Anulado' ? { textDecoration: 'line-through' } : undefined}>{soles(p.monto)}</td>
                              <td><Estado tipo={TIPO_ESTADO[p.estado] || 'neutro'}>{p.estado}</Estado></td>
                              <td className="d-none d-lg-table-cell">{p.registrado_por ? p.registrado_por : <span className="text-muted small">Sin registro</span>}</td>
                              <td className="small">{p.estado === 'Anulado'
                                ? <><strong>{p.anulado_por || '?'}</strong> · {fechaHora(p.anulado_en)}<div className="text-danger">{p.anulado_motivo || ''}</div></>
                                : '-'}</td>
                            </tr>
                          ))}
                </tbody>
              </table>
            </div>
          <ControlesPagina lista={pagPagos} />
            <small className="text-muted d-block mt-2">Los pagos registrados antes de activar la auditoría aparecen como "Sin registro" en la columna "Registró".</small>
          </div>

          <div className="table-container mt-3">
            <h6 className="fw-bold mb-2"><i className="fas fa-globe me-2"></i>Cobros en línea</h6>
            <div className="table-responsive">
              <table className="table table-sm table-hover align-middle mb-0 aud-tabla">
                <thead className="table-active">
                  <tr><th>Fecha</th><th>Concepto</th><th>Medio</th><th className="text-end">Monto</th><th>Resultado</th><th>Respuesta / referencia</th><th>N.º venta</th><th>Usuario</th></tr>
                </thead>
                <tbody id="tabla-transacciones">
                  {falloTx ? <tr><td colSpan={8} className="text-center text-danger py-3">{falloTx}</td></tr>
                    : tx === null ? <FilasCargando columnas={8} />
                      : !tx.length ? <FilaVacia columnas={8} icono="fa-globe" texto="Sin cobros en línea en ese rango" />
                        : pagTx.filas.map((t, i) => (
                          <tr key={t.id ?? i}>
                            <td className="text-nowrap">{fechaHora(t.creado_en)}</td>
                            <td>{t.concepto}{t.modo_prueba ? <> <Estado tipo="aviso">PRUEBA</Estado></> : null}</td>
                            <td className="text-nowrap">{t.tarjeta_marca || t.metodo} •••• {t.tarjeta_ultimos4 || ''}</td>
                            <td className="text-end monto">{soles(t.monto)}</td>
                            <td><Estado tipo={TIPO_TX[t.estado] || 'neutro'}>{t.estado}</Estado></td>
                            <td className="small">{t.mensaje || ''}<div className="text-muted">{t.referencia || ''}</div></td>
                            <td className="text-nowrap">{t.comprobante || '-'}</td>
                            <td>{t.usuario || '-'}</td>
                          </tr>
                        ))}
                </tbody>
              </table>
            </div>
          <ControlesPagina lista={pagTx} />
            <small className="text-muted d-block mt-2">Cada intento queda registrado, también los rechazados. "Reembolsado" = anulado o devuelto automáticamente porque no se pudo registrar. "Pendiente" = Mercado Pago lo está revisando; se registra solo cuando lo aprueba.</small>
          </div>
        </div>

        {/* ================= MONITOR DE CAJA ================= */}
        <div className={tab === 'caja' ? '' : 'd-none'} id="tab-caja">
          <div className="table-container mb-3">
            <div className="row g-2 align-items-end">
              <div className="col-12"><FiltrosRapidos opciones={PERIODOS} valor={periodoActual(filCaja)} alCambiar={periodoCaja} /></div>
              <div className="col-6 col-md-3"><label className="form-label small mb-1" htmlFor="caja_desde">Desde</label>
                <input type="date" {...rangoFecha('filtro')} id="caja_desde" className="form-control" value={filCaja.desde} max={filCaja.hasta || hoyTexto()} onChange={(e) => setFilCaja(f => ({ ...f, desde: e.target.value }))} /></div>
              <div className="col-6 col-md-3"><label className="form-label small mb-1" htmlFor="caja_hasta">Hasta</label>
                <input type="date" {...rangoFecha('filtro')} id="caja_hasta" className="form-control" value={filCaja.hasta} max={hoyTexto()} onChange={(e) => setFilCaja(f => ({ ...f, hasta: e.target.value }))} /></div>
            </div>
          </div>

          {falloCaja ? <div className="table-container text-danger text-center py-4">{falloCaja}</div> : !rc ? <div className="table-container text-center py-4">Cargando...</div> : (
            <>
              {/* Ingresos por medio */}
              <h6 className="fw-bold mb-2"><i className="fas fa-arrow-down me-2 text-success"></i>Ingresos: {soles(rc.ingresos)}</h6>
              <div className="row g-2 mb-3">
                {rc.porMedio.map(m => (
                  <div className="col-6 col-lg-3" key={m.medio}>
                    <div className="medio-tarjeta">
                      <EtiquetaMedio medio={m.medio} />
                      <div className="medio-total">{soles(m.total)}</div>
                      <div className="medio-n">{m.cantidad} cobro{m.cantidad === 1 ? '' : 's'}</div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Egresos, anulados y efectivo */}
              <div className="row g-2 mb-3">
                <div className="col-md-4">
                  <div className="medio-tarjeta">
                    <EtiquetaTipo tipo="Egreso" />
                    <div className="medio-total monto-egreso">− {soles(rc.egresos.total)}</div>
                    <div className="medio-n">{rc.egresos.cantidad} salida{rc.egresos.cantidad === 1 ? '' : 's'} de efectivo{rc.egresos.porCategoria.length ? ': ' + rc.egresos.porCategoria.map(c => `${c.categoria} ${soles(c.total)}`).join(' · ') : ''}</div>
                  </div>
                </div>
                <div className="col-md-4">
                  <div className="medio-tarjeta">
                    <EtiquetaTipo tipo="Anulado" />
                    <div className="medio-total monto-anulado">{soles(rc.anulados.pagos.total)}</div>
                    <div className="medio-n">{rc.anulados.pagos.cantidad} cobro{rc.anulados.pagos.cantidad === 1 ? '' : 's'} anulado{rc.anulados.pagos.cantidad === 1 ? '' : 's'}{rc.anulados.egresos.cantidad ? ` · ${rc.anulados.egresos.cantidad} salida(s) anulada(s)` : ''} (no cuentan)</div>
                  </div>
                </div>
                <div className="col-md-4">
                  <div className="medio-tarjeta">
                    <EtiquetaMedio medio="Efectivo" />
                    <div className="medio-total">{soles(rc.efectivoNeto)}</div>
                    <div className="medio-n">efectivo que debió quedar (cobrado − salidas){cajaMon.cierres.length ? ` · diferencia en cierres: ${soles(rc.diferenciaCierres)}` : ''}</div>
                  </div>
                </div>
              </div>

              {/* Movimientos */}
              <div className="table-container mb-3">
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                  <h6 className="fw-bold mb-0"><i className="fas fa-exchange-alt me-2"></i>Movimientos</h6>
                  <div className="d-flex flex-wrap gap-2">
                    <FiltrosRapidos valor={filtroTipo} alCambiar={setFiltroTipo} opciones={['Todos', 'Ingreso', 'Egreso', 'Anulados'].map(t => ({ id: t, texto: t === 'Ingreso' ? 'Ingresos' : t === 'Egreso' ? 'Egresos' : t }))} />
                    <select className="form-select form-select-sm" style={{ width: 'auto' }} value={filtroMedio} onChange={(e) => setFiltroMedio(e.target.value)} aria-label="Medio">
                      <option value="Todos">Todos los medios</option>{MEDIOS.map(m => <option key={m}>{m}</option>)}
                    </select>
                  </div>
                </div>
                <div className="table-responsive">
                  <table className="table table-hover align-middle mb-0">
                    <thead className="table-active"><tr><th>Fecha</th><th>Tipo</th><th>Medio</th><th>Detalle</th><th>Persona</th><th>Registró</th><th className="text-end">Monto</th></tr></thead>
                    <tbody id="tabla-caja-mov">
                      {!movFiltrados.length ? <FilaVacia columnas={7} icono="fa-cash-register" texto="Sin movimientos con esos filtros" />
                        : pagMov.filas.map(m => {
                          const anulado = /nulado/.test(m.tipo);
                          return (
                            <tr key={m.origen + m.id} className={anulado ? 'text-muted' : ''}>
                              <td className="text-nowrap">{fechaHora(m.fecha)}</td>
                              <td><EtiquetaTipo tipo={m.tipo} /></td>
                              <td><EtiquetaMedio medio={m.medio} />{m.medio !== 'Online' && m.metodo_pago && (m.medio === 'Yape/Plin' || m.medio === 'En partes') ? <div className="small text-muted">{m.metodo_pago}</div> : null}</td>
                              <td className="small">{m.detalle}{m.comprobante ? <div className="text-muted">{m.comprobante}</div> : null}
                                {anulado ? <div className="text-danger">Anuló {m.anulado_por || '?'}: {m.anulado_motivo || ''}</div> : null}</td>
                              <td>{m.persona ? <NombrePersona nombre={m.persona} ancho={160} /> : '-'}</td>
                              <td className="small">{m.usuario || '-'}</td>
                              <td className={`text-end fw-bold text-nowrap ${anulado ? 'monto-anulado' : m.tipo === 'Egreso' ? 'monto-egreso' : ''}`}>{m.tipo === 'Egreso' ? '− ' : ''}{soles(m.monto)}</td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
                <ControlesPagina lista={pagMov} />
              </div>

              {/* Cierres del período */}
              <div className="table-container">
                <h6 className="fw-bold mb-2"><i className="fas fa-lock me-2"></i>Cierres de caja del período</h6>
                <div className="table-responsive">
                  <table className="table table-sm align-middle mb-0">
                    <thead className="table-active"><tr><th>Día</th><th className="text-end">Total cobrado</th><th className="text-end">Efectivo esperado</th><th className="text-end">Contado</th><th>Resultado</th><th>Cerró</th><th>Observaciones</th></tr></thead>
                    <tbody>
                      {!cajaMon.cierres.length ? <FilaVacia columnas={7} icono="fa-lock-open" texto="Sin cierres de caja en ese período" />
                        : pagCierres.filas.map(c => (
                          <tr key={c.id}>
                            <td className="text-nowrap">{String(c.fecha).split('-').reverse().join('/')}</td>
                            <td className="text-end">{soles(c.total_cobrado)}</td><td className="text-end">{soles(c.esperado_efectivo)}</td><td className="text-end">{soles(c.declarado_efectivo)}</td>
                            <td><Estado tipo={c.diferencia === 0 ? 'ok' : c.diferencia > 0 ? 'aviso' : 'error'}>{c.diferencia === 0 ? 'Cuadró' : c.diferencia > 0 ? `Sobró ${soles(c.diferencia)}` : `Faltó ${soles(-c.diferencia)}`}</Estado></td>
                            <td className="small">{c.cerrado_por || '-'}</td><td className="small">{c.observaciones || ''}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
                <ControlesPagina lista={pagCierres} />
              </div>
            </>
          )}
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
