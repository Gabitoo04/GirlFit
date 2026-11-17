// =============================================
// GIRL FIT - Panel de Control (diseño del prototipo de Claude Design)
// =============================================
// Botones rápidos, 4 indicadores de hoy frente a ayer a la misma hora, gráfico de ingresos acumulados por hora,
// lo cobrado hoy por método, las últimas ventas y la actividad reciente (bitácora). Datos de /api/dashboard/resumen.
// Tiempo real: pagos, asistencias, stock y delivery (áreas 'cuentas', 'productos' y 'delivery').
import { useCallback, useEffect, useState } from 'react';
import Pagina from '../componentes/Pagina.jsx';
import { api } from '../nucleo/api';
import { useTiempoReal } from '../nucleo/tiempoReal';
import './Dashboard.css';
import { FilasCargando } from '../componentes/Ui.jsx';

const soles = (n) => 'S/ ' + Number(n || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const hora = (f) => new Date(f).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false });

// "▲ 12% frente a ayer a esta hora" (o la diferencia en número cuando ayer fue 0)
function Comparacion({ hoy, ayer, dinero = false }) {
  const igual = Math.round(hoy * 100) === Math.round(ayer * 100);
  const sube = hoy > ayer;
  let texto;
  if (igual) texto = 'igual que ayer a esta hora';
  else if (ayer > 0) texto = `${Math.round(Math.abs(hoy - ayer) / ayer * 100)}% frente a ayer a esta hora`;
  else texto = `ayer a esta hora: ${dinero ? soles(0) : 0}`;
  return (
    <span className={`dash-comparacion ${igual ? '' : sube ? 'sube' : 'baja'}`}>
      {!igual && (sube ? '▲ ' : '▼ ')}{texto}
    </span>
  );
}

// Curva suave que pasa por todos los puntos sin "pasarse" (interpolación monótona de Fritsch-Carlson): como los
// ingresos son acumulados, la curva nunca baja donde los datos no bajan. Devuelve el atributo "d" de un <path>.
function curvaSuave(pts) {
  if (pts.length < 2) return pts.length ? `M${pts[0][0]},${pts[0][1]}` : '';
  const n = pts.length;
  const dx = [], m = [], t = new Array(n);
  for (let i = 0; i < n - 1; i++) { dx[i] = pts[i + 1][0] - pts[i][0]; m[i] = (pts[i + 1][1] - pts[i][1]) / dx[i]; }
  t[0] = m[0]; t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = t[i] / m[i], b = t[i + 1] / m[i], h = a * a + b * b;
    if (h > 9) { const k = 3 / Math.sqrt(h); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; }
  }
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const c = dx[i] / 3;
    d += ` C${pts[i][0] + c},${pts[i][1] + c * t[i]} ${pts[i + 1][0] - c},${pts[i + 1][1] - c * t[i + 1]} ${pts[i + 1][0]},${pts[i + 1][1]}`;
  }
  return d;
}

// Lo acumulado (hasta cada hora) -> lo cobrado en cada hora. La primera incluye lo de antes de las 6.
const porCadaHora = (acum) => acum.map((v, i) => (v === null ? null : Math.max(0, v - (i ? acum[i - 1] || 0 : 0))));

// Gráfico propio (SVG) en olas: lo cobrado en cada hora, hoy (rosa) frente a ayer (dorado), con relleno degradado.
// Al pasar el mouse (o el dedo) se ve lo cobrado en esa hora, hoy y ayer.
function GraficoHoras({ porHora }) {
  const [sobre, setSobre] = useState(null); // índice de la hora señalada
  const ancho = 640, alto = 230, izq = 52, der = 12, arr = 16, abj = 28;
  const { horas } = porHora;
  const hoy = porCadaHora(porHora.hoy);
  const ayer = porCadaHora(porHora.ayer);
  const maximo = Math.max(1, ...hoy.filter(v => v !== null), ...ayer);
  const paso = Math.pow(10, Math.floor(Math.log10(maximo)));
  const tope = Math.ceil(maximo / paso) * paso;
  const x = (i) => izq + (i / (horas.length - 1)) * (ancho - izq - der);
  const y = (v) => arr + (1 - v / tope) * (alto - arr - abj);
  const puntos = (vals) => vals.map((v, i) => (v === null ? null : [x(i), y(v)])).filter(Boolean);
  const ultimo = hoy.reduce((u, v, i) => (v === null ? u : i), -1);
  const lineasY = [0, 0.25, 0.5, 0.75, 1].map(f => tope * f);
  const ptsHoy = puntos(hoy);
  const curvaHoy = curvaSuave(ptsHoy);
  const senalar = (e) => {
    const caja = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - caja.left) / caja.width) * ancho;
    const i = Math.round(((px - izq) / (ancho - izq - der)) * (horas.length - 1));
    setSobre(i < 0 || i >= horas.length ? null : i);
  };
  const etiquetaX = sobre === null ? 0 : Math.min(Math.max(x(sobre), izq + 70), ancho - der - 70);
  return (
    <svg className="dash-grafico" viewBox={`0 0 ${ancho} ${alto}`} role="img" aria-label="Ingresos acumulados por hora, hoy frente a ayer"
      onPointerMove={senalar} onPointerLeave={() => setSobre(null)}>
      <defs>
        <linearGradient id="dash-degradado" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FF9EC4" stopOpacity=".45" />
          <stop offset="100%" stopColor="#FF9EC4" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="dash-degradado-ayer" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#F2C14E" stopOpacity=".35" />
          <stop offset="100%" stopColor="#F2C14E" stopOpacity="0" />
        </linearGradient>
      </defs>
      {lineasY.map(v => (
        <g key={v}>
          <line x1={izq} x2={ancho - der} y1={y(v)} y2={y(v)} className="dash-grafico-guia" />
          <text x={izq - 8} y={y(v) + 4} textAnchor="end" className="dash-grafico-eje">{v >= 1000 ? `${(v / 1000).toLocaleString('es-PE', { maximumFractionDigits: 1 })}k` : Math.round(v)}</text>
        </g>
      ))}
      {horas.map((h, i) => (i % 2 === 0 ? <text key={h} x={x(i)} y={alto - 8} textAnchor="middle" className="dash-grafico-eje">{h}h</text> : null))}
      {(() => { const p = puntos(ayer); return p.length > 1 ? <path d={`${curvaSuave(p)} L${p[p.length - 1][0]},${y(0)} L${p[0][0]},${y(0)} Z`} fill="url(#dash-degradado-ayer)" className="dash-area-hoy" /> : null; })()}
      <path d={curvaSuave(puntos(ayer))} className="dash-linea-ayer" />
      {ptsHoy.length > 1 && <path d={`${curvaHoy} L${ptsHoy[ptsHoy.length - 1][0]},${y(0)} L${ptsHoy[0][0]},${y(0)} Z`} fill="url(#dash-degradado)" className="dash-area-hoy" />}
      <path d={curvaHoy} className="dash-linea-hoy" />
      {ultimo >= 0 && sobre === null && <circle cx={x(ultimo)} cy={y(hoy[ultimo])} r="5" className="dash-punto-hoy"><title>{soles(hoy[ultimo])}</title></circle>}
      {sobre !== null ? (
        <g className="dash-sobre" pointerEvents="none">
          <line x1={x(sobre)} x2={x(sobre)} y1={arr} y2={y(0)} className="dash-sobre-guia" />
          <circle cx={x(sobre)} cy={y(ayer[sobre] || 0)} r="4" className="dash-punto-ayer" />
          {hoy[sobre] !== null ? <circle cx={x(sobre)} cy={y(hoy[sobre])} r="5" className="dash-punto-hoy" /> : null}
          <g transform={`translate(${etiquetaX - 66}, ${arr})`}>
            <rect width="132" height="50" rx="10" className="dash-sobre-caja" />
            <text x="10" y="17" className="dash-sobre-hora">{sobre === 0 ? `Hasta las ${horas[0]}:00` : `De ${horas[sobre] - 1} a ${horas[sobre]} h`}</text>
            <text x="10" y="32" className="dash-sobre-hoy">Hoy: {hoy[sobre] === null ? '—' : soles(hoy[sobre])}</text>
            <text x="10" y="45" className="dash-sobre-ayer">Ayer: {soles(ayer[sobre] || 0)}</text>
          </g>
        </g>
      ) : null}
    </svg>
  );
}

const COLOR_METODO = { Efectivo: '#2E7D5B', Yape: '#7B2D8E', Plin: '#00A3B4', Tarjeta: '#2E2E2E', Transferencia: '#C98A00' };
const ICONO_TIPO = { membresia: ['fa-id-card', 'Membresía'], tienda: ['fa-shopping-bag', 'Tienda'], delivery: ['fa-truck', 'Delivery'], otro: ['fa-receipt', 'Pago'] };

// Códigos de la bitácora en palabras de recepción
const colorAccion = (accion) => (accion === 'LOGIN' ? 'bg-info text-dark' : accion === 'REGISTRO' ? 'bg-success' : accion === 'RECUPERACION' ? 'bg-warning text-dark' : 'bg-secondary');
const ACCIONES = {
  LOGIN: 'Inició sesión', LOGOUT: 'Cerró sesión', LOGIN_FALLIDO: 'Intento fallido', BLOQUEO: 'Cuenta bloqueada', RECUPERACION: 'Recuperó su clave',
  REGISTRO: 'Registro', CREACION: 'Nuevo registro', MODIFICACION: 'Cambio', ELIMINACION: 'Eliminó', ANULACION: 'Anuló', CIERRE_CAJA: 'Cierre de caja',
  CONSENTIMIENTO: 'Autorización', CONGELAMIENTO: 'Congelamiento', RECORDATORIO: 'Recordatorio enviado'
};
const textoAccion = (a) => ACCIONES[a] || String(a || '').toLowerCase().replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
const DESCRIPCIONES = { 'Inicio de sesión exitoso': 'Entró al sistema', 'Cerró sesión': 'Salió del sistema' };

export default function Dashboard({ sesion, ir }) {
  const [datos, setDatos] = useState(null); // null = cargando
  const [falla, setFalla] = useState(false);
  const [actividades, setActividades] = useState(null);
  const [fallaActividad, setFallaActividad] = useState(false);
  const puede = (modulo) => sesion.opciones === null || sesion.opciones.includes(modulo);

  const cargar = useCallback(async () => {
    try {
      const d = await api('/api/dashboard/resumen');
      if (d.success) { setDatos(d.resumen); setFalla(false); }
    } catch (e) { console.error('Error al cargar el dashboard:', e); setFalla(true); }
  }, []);
  const cargarBitacora = useCallback(async () => {
    try { setActividades(await api('/api/bitacora/reciente')); setFallaActividad(false); } catch (e) { console.error(e); setFallaActividad(true); }
  }, []);

  useEffect(() => { cargar(); cargarBitacora(); }, [cargar, cargarBitacora]);
  // PIN de anulación del día: solo lo recibe el perfil Administrador (a los demás el servidor responde 403)
  const [pinHoy, setPinHoy] = useState(null);
  const [verPin, setVerPin] = useState(false);
  useEffect(() => { if (sesion.perfil === 'Admin') api('/api/seguridad/pin-anulacion').then(setPinHoy).catch(() => {}); }, [sesion.perfil]);
  useTiempoReal(['cuentas', 'productos', 'delivery'], () => { cargar(); cargarBitacora(); });

  // Tarjeta de indicador: lleva a su módulo (si el perfil no lo tiene, no se ve como botón)
  const indicador = ({ modulo, id, titulo, icono, valor, pie, oscura }) => {
    const entra = puede(modulo);
    const abrir = () => ir(`/${modulo}`);
    return (
      <div className="col-sm-6 col-xl-3" key={id}>
        <div className={`dash-indicador${oscura ? ' oscura' : ''}${entra ? ' dash-clicable' : ''}`}
          {...(entra ? { onClick: abrir, onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir(); } }, role: 'link', tabIndex: 0, title: `Ir a ${titulo}` } : {})}>
          <div className="dash-indicador-titulo"><span>{titulo}</span><i className={`fas ${icono}`}></i></div>
          <div className="dash-indicador-valor" id={id}>{valor}</div>
          <div className="dash-indicador-pie">{pie}</div>
        </div>
      </div>
    );
  };

  const botones = (
    <div className="d-flex flex-wrap align-items-center gap-2">
      {pinHoy ? (
        <button type="button" className="dash-pin" onClick={() => setVerPin(v => !v)} title="PIN para anular notas de venta: cambia cada día. Tócalo para verlo u ocultarlo.">
          <i className="fas fa-lock"></i><span>PIN de hoy</span><b id="dash-pin">{verPin ? pinHoy.pin : '••••••'}</b><i className={`fas ${verPin ? 'fa-eye-slash' : 'fa-eye'}`}></i>
        </button>
      ) : null}
      {puede('pagos') && <button type="button" className="btn btn-outline-dark fw-bold" onClick={() => ir('/pagos?nuevo=1')}><i className="fas fa-cash-register me-2"></i>Registrar pago</button>}
      {puede('productos') && <button type="button" className="btn btn-outline-dark fw-bold" onClick={() => ir('/productos?vender=1')}><i className="fas fa-bolt me-2"></i>Venta rápida</button>}
      {puede('inscripcion') && <button type="button" className="btn btn-gym fw-bold" onClick={() => ir('/inscripcion')}><i className="fas fa-user-plus me-2"></i>Inscribir clienta</button>}
    </div>
  );

  const d = datos;
  const totalMetodos = d ? d.porMetodo.reduce((s, m) => s + m.total, 0) : 0;

  return (
    <Pagina titulo="Panel de Control" icono="fa-home" sesion={sesion} ir={ir} acciones={botones}
      ayuda="El resumen de hoy comparado con ayer a la misma hora. Toca una tarjeta para ir a ese módulo.">
      {falla && !d && <div className="alert alert-warning">No se pudo cargar el resumen del día. Revisa la conexión y vuelve a intentarlo.</div>}

      {/* Indicadores */}
      {!d ? (
        <div className="row g-3" aria-busy="true"><span className="visually-hidden">Cargando…</span>
          {[1, 2, 3, 4].map(i => <div className="col-sm-6 col-xl-3" key={i}><span className="gf-hueso d-block" style={{ height: 132, borderRadius: 20 }}></span></div>)}
        </div>
      ) : (
        <div className="row g-3">
          {indicador({ modulo: 'pagos', id: 'stat-ingresos', titulo: 'Ingresos hoy', icono: 'fa-coins', oscura: true,
            valor: soles(d.ingresos.hoy), pie: <Comparacion hoy={d.ingresos.hoy} ayer={d.ingresos.ayer} dinero /> })}
          {indicador({ modulo: 'membresias', id: 'stat-membresias', titulo: 'Membresías activas', icono: 'fa-id-card',
            valor: d.membresiasActivas, pie: <span className="dash-comparacion">socias con membresía vigente</span> })}
          {indicador({ modulo: 'historial_ventas', id: 'stat-tienda', titulo: 'Ventas de tienda', icono: 'fa-shopping-bag',
            valor: d.ventasTienda.hoy, pie: <Comparacion hoy={d.ventasTienda.hoy} ayer={d.ventasTienda.ayer} /> })}
          {indicador({ modulo: 'asistencias', id: 'stat-asistencias', titulo: 'Asistencias hoy', icono: 'fa-door-open',
            valor: d.asistencias.hoy, pie: <Comparacion hoy={d.asistencias.hoy} ayer={d.asistencias.ayer} /> })}
        </div>
      )}

      <div className="row g-3 mt-1">
        {/* Gráfico hoy frente a ayer */}
        <div className="col-lg-8">
          <div className="dash-tarjeta h-100">
            <div className="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-2">
              <div>
                <h5 className="mb-0">Ingresos del día</h5>
                <p className="text-muted small mb-0">Lo cobrado en cada hora, de 6 a 22 h</p>
              </div>
              <div className="dash-leyenda"><span className="hoy"></span>Hoy <span className="ayer"></span>Ayer</div>
            </div>
            {d ? <GraficoHoras porHora={d.porHora} /> : <div className="dash-grafico-vacio"></div>}
          </div>
        </div>

        {/* Hoy por método */}
        <div className="col-lg-4">
          <div className="dash-tarjeta h-100">
            <h5 className="mb-0">Hoy por método</h5>
            <p className="text-muted small mb-3">Un pago en partes suma cada parte en su método</p>
            {!d ? null : !d.porMetodo.length ? <p className="text-muted text-center my-4">Aún no hay cobros hoy.</p> : (
              <ul className="dash-metodos" id="lista-metodos">
                {d.porMetodo.map(m => (
                  <li key={m.metodo}>
                    <div className="d-flex justify-content-between"><span className="fw-bold">{m.metodo}</span><span>{soles(m.total)}</span></div>
                    <div className="dash-barra"><span style={{ width: `${totalMetodos ? Math.max(3, m.total / totalMetodos * 100) : 0}%`, background: COLOR_METODO[m.metodo] || '#AD5577' }}></span></div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      <div className="row g-3 mt-1">
        {/* Últimas ventas */}
        <div className="col-lg-5">
          <div className="dash-tarjeta h-100">
            <div className="d-flex justify-content-between align-items-center mb-2">
              <h5 className="mb-0">Últimas ventas</h5>
              {puede('pagos') && <button type="button" className="btn btn-link btn-sm fw-bold p-0" onClick={() => ir('/pagos')}>Ver todas</button>}
            </div>
            {!d ? null : !d.ultimasVentas.length ? <p className="text-muted text-center my-4">Todavía no hay ventas.</p> : (
              <ul className="dash-ventas" id="lista-ultimas-ventas">
                {d.ultimasVentas.map(v => {
                  const [icono, tipo] = ICONO_TIPO[v.tipo] || ICONO_TIPO.otro;
                  return (
                    <li key={v.id}>
                      <span className={`dash-venta-icono ${v.tipo}`} title={tipo}><i className={`fas ${icono}`}></i></span>
                      <div className="flex-grow-1 text-truncate">
                        <div className="fw-bold text-truncate">{v.concepto}</div>
                        <div className="text-muted small text-truncate">{v.clienta || 'Sin clienta'} · {v.metodo === 'Mixto' ? 'En partes' : v.metodo} · {hora(v.fecha)}</div>
                      </div>
                      <span className="fw-bold text-nowrap">{soles(v.monto)}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        {/* Actividad reciente (bitácora) */}
        <div className="col-lg-7">
          <div className="dash-tarjeta h-100">
            <h5 className="mb-2">Actividad Reciente</h5>
            <div className="table-responsive dash-actividad">
              <table className="table table-hover align-middle mb-0">
                <thead><tr><th>Cuándo</th><th>Quién</th><th>Qué hizo</th><th>Detalle</th></tr></thead>
                <tbody id="tabla-bitacora">
                  {fallaActividad ? <tr><td colSpan={4} className="text-center text-danger">Error al cargar la actividad.</td></tr>
                    : actividades === null ? <FilasCargando columnas={4} />
                      : !actividades.length ? <tr><td colSpan={4} className="text-center">Todavía no hay actividad en las últimas 24 horas.</td></tr>
                        : actividades.map((a, i) => (
                          <tr key={i}>
                            <td className="text-nowrap small">{new Date(a.fecha).toLocaleString('es-PE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })}</td>
                            <td className="text-nowrap">{a.usuario || 'Sistema'}</td>
                            <td><span className={`badge ${colorAccion(a.accion)}`}>{textoAccion(a.accion)}</span></td>
                            <td className="small">{DESCRIPCIONES[a.descripcion] || a.descripcion}</td>
                          </tr>
                        ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </Pagina>
  );
}
