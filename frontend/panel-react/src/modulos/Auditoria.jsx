// =============================================
// GIRL FIT - Módulo de Auditoría
// =============================================
// Diseño del prototipo ("Control"): va en la sección "Auditoría y reclamos" junto al Libro de Reclamaciones.
// Actividad: eventos agrupados por día con un ícono por tipo; el detalle "antes / después" se abre en un panel lateral.
// Pagos: verificación (estado, quién cobró, quién anuló y por qué) con totales y cobros en línea.
// Caja: monitor de movimientos y cierres.
// Mismas rutas y mensajes que el módulo antiguo (frontend/panel/js/auditoria.js).
import { useCallback, useEffect, useRef, useState } from 'react';
import Offcanvas from 'react-bootstrap/Offcanvas';
import Pagina from '../componentes/Pagina.jsx';
import { Buscador, Estado, FilaVacia, FiltrosRapidos, NombrePersona, FilasCargando } from '../componentes/Ui.jsx';
import './Auditoria.css';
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

// Cómo se muestra cada código del sistema: texto en español y color del <Estado>
const ACCIONES = {
  LOGIN: ['Inicio de sesión', 'neutro'], LOGOUT: ['Cierre de sesión', 'neutro'], LOGIN_FALLIDO: ['Intento fallido de ingreso', 'aviso'],
  BLOQUEO: ['Cuenta bloqueada', 'error'], CREACION: ['Se creó', 'ok'], MODIFICACION: ['Se modificó', 'neutro'], ELIMINACION: ['Se eliminó', 'error'],
  ANULACION: ['Se anuló', 'error'], VENTA_TIENDA: ['Venta de tienda', 'ok'], RECUPERACION: ['Recuperación de contraseña', 'aviso'],
  PAGO_EN_LINEA: ['Pago en línea', 'neutro'], CONGELAMIENTO: ['Congelamiento', 'neutro'], CONSENTIMIENTO: ['Consentimiento', 'neutro'],
  AUTOMATICO: ['Lo hizo el sistema', 'neutro'], AVISO: ['Aviso en la campana', 'neutro'], OPERACION: ['Operación', 'neutro'], PIN_FALLIDO: ['PIN de anulación incorrecto', 'error']
};
const MODULOS = {
  auth: 'Acceso al sistema', asistencias: 'Asistencias', caja: 'Cierre de caja', carrusel: 'Carrusel', clases: 'Clases', clientes: 'Clientas',
  configuracion: 'Configuración', gestion_tienda: 'Gestión de tienda', inscripcion: 'Inscripción', membresias: 'Membresías', pagos: 'Pagos',
  perfiles: 'Perfiles', productos: 'Productos', reclamaciones: 'Reclamaciones', reportes: 'Reportes', rutinas: 'Rutinas', usuarios: 'Usuarios',
  sedes: 'Sedes', entrenadoras: 'Equipo de entrenamiento', espacios: 'Espacios', equipos: 'Equipos', personal: 'Personal', cuentas: 'Cuentas'
};
// Ícono y color de cada evento (lista de actividad, como el prototipo)
const ICONO_ACCION = {
  LOGIN: ['fa-right-to-bracket', 'neutro'], LOGOUT: ['fa-right-from-bracket', 'neutro'], LOGIN_FALLIDO: ['fa-lock', 'aviso'], BLOQUEO: ['fa-lock', 'error'],
  CREACION: ['fa-plus', 'ok'], MODIFICACION: ['fa-pen', 'neutro'], ELIMINACION: ['fa-trash-alt', 'error'], ANULACION: ['fa-ban', 'error'],
  VENTA_TIENDA: ['fa-bag-shopping', 'ok'], RECUPERACION: ['fa-key', 'aviso'], PAGO_EN_LINEA: ['fa-globe', 'neutro'], CONGELAMIENTO: ['fa-snowflake', 'neutro'],
  CONSENTIMIENTO: ['fa-file-signature', 'neutro'], AUTOMATICO: ['fa-robot', 'info'], AVISO: ['fa-bell', 'info'], OPERACION: ['fa-pen-to-square', 'neutro'],
  PIN_FALLIDO: ['fa-lock', 'error']
};
// Lo que conviene revisar: se marca con una etiqueta a la derecha
const DELICADAS = { ANULACION: 'Anulación', ELIMINACION: 'Eliminación', BLOQUEO: 'Bloqueo', LOGIN_FALLIDO: 'Ingreso fallido', PIN_FALLIDO: 'PIN incorrecto' };
// "Hoy", "Ayer" o "lunes 16 de noviembre"
function nombreDia(f) {
  const d = new Date(f);
  const hoy = new Date();
  const dia = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dif = Math.round((dia(hoy) - dia(d)) / 86400000);
  if (dif === 0) return 'Hoy';
  if (dif === 1) return 'Ayer';
  return d.toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long', year: d.getFullYear() === hoy.getFullYear() ? undefined : 'numeric' });
}
const hora = (f) => new Date(f).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });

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
  { id: 'accesos', texto: 'Accesos al sistema', modulo: 'auth', accion: '' }, { id: 'anulaciones', texto: 'Anulaciones', modulo: '', accion: 'ANULACION' },
  { id: 'automatico', texto: 'Automático', modulo: '', accion: '', usuario: 'sistema' }
];
const ICONO_TIPO = { todo: 'fa-layer-group', pagos: 'fa-money-bill-wave', caja: 'fa-cash-register', productos: 'fa-tags', accesos: 'fa-right-to-bracket', anulaciones: 'fa-ban', automatico: 'fa-robot' };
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

// Contenido del panel "Detalle del evento": datos del evento, cambios "antes / después" y los demás datos
function Detalle({ a }) {
  const det = a.detalle;
  const esCambio = (v) => v && typeof v === 'object' && 'antes' in v && 'despues' in v;
  const esObjeto = det && typeof det === 'object' && !Array.isArray(det);
  const cambios = esObjeto ? Object.entries(det).filter(([, v]) => esCambio(v)) : [];
  const otros = esObjeto ? Object.entries(det).filter(([, v]) => !esCambio(v)) : [];
  const campos = [['Quién', (a.usuario || 'Sistema') + (a.perfil ? ` · ${a.perfil}` : '')], ['Cuándo', fechaHora(a.fecha)], ['Módulo', a.modulo ? nombreModulo(a.modulo) : '-'],
    ['Qué se hizo', a.descripcion || nombreAccion(a.accion)], ['Registro', `${a.entidad || '-'}${a.entidad_id ? ' #' + a.entidad_id : ''}`], ['IP', a.ip || '-']];
  return (
    <div className="d-flex flex-column gap-3">
      {campos.map(([k, v]) => <div className="aud-campo" key={k}><span>{k}</span><b>{v}</b></div>)}
      {cambios.length ? (
        <>
          <span className="aud-subtitulo">Cambios</span>
          {cambios.map(([k, v]) => (
            <div key={k}>
              <span className="small fw-bold text-muted d-block mb-1">{nombreCampo(k)}</span>
              <div className="aud-cambio">
                <div className="antes"><span>Antes</span><b>{texto(v.antes ?? '(vacío)')}</b></div>
                <div className="despues"><span>Después</span><b>{texto(v.despues ?? '(vacío)')}</b></div>
              </div>
            </div>
          ))}
        </>
      ) : null}
      {otros.length ? (
        <>
          <span className="aud-subtitulo">Datos</span>
          {otros.map(([k, v]) => <div className="aud-campo" key={k}><span>{nombreCampo(k)}</span><b><MostrarValor v={v} /></b></div>)}
        </>
      ) : null}
      {det && !esObjeto ? <pre className="small bg-light p-2 rounded mb-0">{typeof det === 'string' ? det : JSON.stringify(det, null, 2)}</pre> : null}
    </div>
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
  // Barras: la más grande ocupa todo el ancho (prototipo: "Cobros")
  const barrasResumen = (lista, clave) => {
    if (!lista.length) return <p className="text-muted small mb-0">Sin cobros</p>;
    const mayor = Math.max(...lista.map(r => Number(r.total)));
    return lista.map((r, i) => (
      <div key={i} className="aud-barra-fila">
        <div className="d-flex align-items-baseline gap-2"><span className="flex-grow-1 fw-bold small">{r[clave] || '-'} <span className="text-muted fw-normal">({r.cantidad})</span></span><b className="small">{soles(r.total)}</b></div>
        <div className="aud-barra"><div style={{ width: `${mayor ? Number(r.total) * 100 / mayor : 0}%` }}></div></div>
      </div>
    ));
  };
  // Actividad agrupada por día
  const grupos = [];
  for (const a of (act ? act.filas : [])) {
    const dia = nombreDia(a.fecha);
    if (!grupos.length || grupos[grupos.length - 1].dia !== dia) grupos.push({ dia, items: [] });
    grupos[grupos.length - 1].items.push(a);
  }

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
    <Pagina titulo="Auditoría" icono="fa-shield-alt" sesion={sesion} ir={ir}>
      <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
        <div className="aud-seg" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'actividad'} className={tab === 'actividad' ? 'activo' : ''} id="btn-tab-actividad" onClick={() => abrirTab('actividad')}><i className="fas fa-user-clock"></i>Actividad</button>
          <button type="button" role="tab" aria-selected={tab === 'pagos'} className={tab === 'pagos' ? 'activo' : ''} id="btn-tab-pagos" onClick={() => abrirTab('pagos')}><i className="fas fa-search-dollar"></i>Verificación de pagos</button>
          <button type="button" role="tab" aria-selected={tab === 'caja'} className={tab === 'caja' ? 'activo' : ''} id="btn-tab-caja" onClick={() => abrirTab('caja')}><i className="fas fa-cash-register"></i>Monitor de caja</button>
        </div>
        <span className="flex-grow-1"></span>
        {tab === 'actividad' ? (
          <>
            <div className="aud-buscar"><Buscador id="act_texto" placeholder="Buscar persona o detalle" valor={filAct.texto} alCambiar={(v) => setFilAct(f => ({ ...f, texto: v }))} ancho={300} /></div>
            <button type="button" className="aud-boton" id="btn-exportar-actividad" onClick={exportarActividad}><i className="fas fa-download"></i>Exportar a Excel (CSV)</button>
          </>
        ) : null}
      </div>

      <div className="tab-content">
        {/* ================= ACTIVIDAD ================= */}
        <div className={tab === 'actividad' ? '' : 'd-none'} id="tab-actividad">
          <form id="formFiltrosActividad" className="d-flex flex-column gap-2 mb-3" onSubmit={filtrarActividad}>
            <div className="d-flex flex-wrap gap-2" id="act_tipos">
              {TIPOS_RAPIDOS.map(t => {
                const usuarioDe = t.usuario || (filAct.usuario_id === 'sistema' ? '' : filAct.usuario_id);
                const activo = t.modulo === filAct.modulo && t.accion === filAct.accion && (t.usuario ? filAct.usuario_id === t.usuario : filAct.usuario_id !== 'sistema');
                return <button key={t.id} type="button" className={`aud-chip${activo ? ' activo' : ''}`} aria-pressed={activo} onClick={() => setFilAct(f => ({ ...f, modulo: t.modulo, accion: t.accion, usuario_id: usuarioDe }))}><i className={`fas ${ICONO_TIPO[t.id]}`}></i>{t.texto}</button>;
              })}
            </div>
            <div className="d-flex flex-wrap align-items-center gap-2">
              <FiltrosRapidos opciones={PERIODOS} valor={periodoActual(filAct)} alCambiar={periodoAct} />
              {/* Desde "a" hasta juntos: en el celular no se separan en dos líneas */}
              <span className="d-inline-flex align-items-center gap-2 text-nowrap">
                <input type="date" {...rangoFecha('filtro')} className="form-control form-control-sm w-auto" id="act_desde" aria-label="Desde" value={filAct.desde} onChange={poneAct('desde')} />
                <span className="small text-muted">a</span>
                <input type="date" {...rangoFecha('filtro')} className="form-control form-control-sm w-auto" id="act_hasta" aria-label="Hasta" value={filAct.hasta} onChange={poneAct('hasta')} />
              </span>
              <select className="form-select form-select-sm w-auto" id="act_usuario" aria-label="Usuario" value={filAct.usuario_id} onChange={poneAct('usuario_id')}>
                <option value="">Todo el personal</option>
                {opciones.usuarios.map(u => <option key={u.id} value={u.id}>{u.nombre}</option>)}
              </select>
              <select className="form-select form-select-sm w-auto" id="act_modulo" aria-label="Módulo" value={filAct.modulo} onChange={poneAct('modulo')}>
                <option value="">Todos los módulos</option>
                {opciones.modulos.map(m => <option key={m} value={m}>{nombreModulo(m)}</option>)}
              </select>
              <select className="form-select form-select-sm w-auto" id="act_accion" aria-label="Qué se hizo" value={filAct.accion} onChange={poneAct('accion')}>
                <option value="">Todo lo que se hizo</option>
                {opciones.acciones.map(a => <option key={a} value={a}>{nombreAccion(a)}</option>)}
              </select>
              <button type="button" className="btn btn-link btn-sm" id="btn-limpiar-actividad" onClick={limpiarActividad}>Limpiar filtros</button>
            </div>
          </form>
          <div className="aud-tarjeta">
            <div id="tabla-actividad">
              {falloAct ? <div className="text-center text-danger py-4">{falloAct}</div>
                : act === null ? [0, 1, 2, 3, 4].map(i => <span key={i} className="gf-hueso d-block my-2" style={{ height: 52, borderRadius: 12 }}></span>)
                  : act.filas.length === 0 ? <div className="aud-vacio"><i className="fas fa-search"></i>No hay actividad con esos filtros. Prueba con otro rango de fechas o quita algún filtro.</div>
                    : grupos.map(g => (
                      <div key={g.dia}>
                        <div className="aud-dia">{g.dia}</div>
                        {g.items.map((a, i) => {
                          const [icono, tipo] = ICONO_ACCION[a.accion] || ['fa-circle-info', 'neutro'];
                          return (
                            <button type="button" key={a.id ?? i} className="aud-evento" onClick={() => setVerDetalle(a)}>
                              <span className={`aud-icono ${tipo}`}><i className={`fas ${icono}`}></i></span>
                              <span className="aud-evento-texto">
                                <span className="aud-evento-titulo">{a.descripcion || nombreAccion(a.accion)}</span>
                                <span className="aud-evento-sub">{a.usuario || 'Sistema'}{a.perfil ? ` (${a.perfil})` : ''} · {a.modulo ? nombreModulo(a.modulo) : nombreAccion(a.accion)}</span>
                              </span>
                              {DELICADAS[a.accion] ? <Estado tipo={tipo === 'error' ? 'error' : 'aviso'}>{DELICADAS[a.accion]}</Estado> : null}
                              <span className="aud-hora">{hora(a.fecha)}</span>
                            </button>
                          );
                        })}
                      </div>
                    ))}
            </div>
            <div className="d-flex justify-content-between align-items-center pt-3">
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
          <div className="aud-tarjeta mb-3">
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
                <div className="col-md-4" key={nombre}><div className="aud-tarjeta aud-kpi">
                  <div className="d-flex justify-content-between"><span className="aud-kpi-titulo">{TARJETAS[nombre].titulo}</span><i className={`fas ${TARJETAS[nombre].icono}`}></i></div>
                  <b className="aud-kpi-valor">{soles(e.total)}</b><span className="small text-muted">{e.cantidad} pago(s)</span></div></div>
              );
            }) : null}
          </div>

          <div className="row g-3 mb-3">
            <div className="col-md-6">
              <div className="aud-tarjeta h-100">
                <span className="aud-titulo">Cobrado por método</span>
                <div id="pag_por_metodo">{pag ? barrasResumen(pag.resumen.porMetodo, 'metodo') : null}</div>
              </div>
            </div>
            <div className="col-md-6">
              <div className="aud-tarjeta h-100">
                <span className="aud-titulo">Cobrado por persona del personal</span>
                <div id="pag_por_usuario">{pag ? barrasResumen(pag.resumen.porUsuario, 'usuario') : null}</div>
              </div>
            </div>
          </div>

          <div className="aud-tarjeta">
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

          <div className="aud-tarjeta mt-3">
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
          <div className="aud-tarjeta mb-3">
            <div className="row g-2 align-items-end">
              <div className="col-12"><FiltrosRapidos opciones={PERIODOS} valor={periodoActual(filCaja)} alCambiar={periodoCaja} /></div>
              <div className="col-6 col-md-3"><label className="form-label small mb-1" htmlFor="caja_desde">Desde</label>
                <input type="date" {...rangoFecha('filtro')} id="caja_desde" className="form-control" value={filCaja.desde} max={filCaja.hasta || hoyTexto()} onChange={(e) => setFilCaja(f => ({ ...f, desde: e.target.value }))} /></div>
              <div className="col-6 col-md-3"><label className="form-label small mb-1" htmlFor="caja_hasta">Hasta</label>
                <input type="date" {...rangoFecha('filtro')} id="caja_hasta" className="form-control" value={filCaja.hasta} max={hoyTexto()} onChange={(e) => setFilCaja(f => ({ ...f, hasta: e.target.value }))} /></div>
            </div>
          </div>

          {falloCaja ? <div className="aud-tarjeta text-danger text-center py-4">{falloCaja}</div> : !rc ? <div className="aud-tarjeta text-center py-4">Cargando...</div> : (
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
              <div className="aud-tarjeta mb-3">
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
              <div className="aud-tarjeta">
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

      {/* Detalle de un evento (panel lateral, como el prototipo) */}
      <Offcanvas show={!!verDetalle} onHide={() => setVerDetalle(null)} placement="end" className="aud-panel">
        <Offcanvas.Header closeButton>
          <div>
            <Offcanvas.Title as="h5" className="fw-bold mb-0">{verDetalle ? nombreAccion(verDetalle.accion) : ''}</Offcanvas.Title>
            <span className="small text-muted">{verDetalle ? `${verDetalle.usuario || 'Sistema'} · ${fechaHora(verDetalle.fecha)}` : ''}</span>
          </div>
        </Offcanvas.Header>
        <Offcanvas.Body id="detalle_cuerpo">{verDetalle ? <Detalle a={verDetalle} /> : null}</Offcanvas.Body>
      </Offcanvas>
    </Pagina>
  );
}
