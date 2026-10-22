// =============================================
// GIRL FIT - Panel de Control (estadísticas, gráfico de ingresos y actividad reciente)
// =============================================
// Misma API que el módulo antiguo (frontend/panel/js/dashboard.js).
// Tiempo real: clientes, pagos y stock (áreas 'cuentas' y 'productos') actualizan las tarjetas y el gráfico.
import { useCallback, useEffect, useRef, useState } from 'react';
import Pagina from '../componentes/Pagina.jsx';
import { api } from '../nucleo/api';
import { useTiempoReal } from '../nucleo/tiempoReal';
import './Dashboard.css';

// Gráfico de barras de ingresos. Se arma aquí (y no con <Grafico>) porque necesita funciones
// en las opciones, y <Grafico> solo recibe la configuración como texto.
function GraficoIngresos({ ingresosSemana }) {
  const lienzo = useRef(null);

  // El backend devuelve { fecha: "2026-09-25", total: 402 }: se generan los últimos 7 días y se cruzan con los datos
  const ultimos7 = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    ultimos7.push({ isoDate: d.toISOString().split('T')[0], label: d.toLocaleDateString('es-PE', { weekday: 'short', day: 'numeric' }) });
  }
  const mapa = {};
  (ingresosSemana || []).forEach(row => { mapa[String(row.fecha).split('T')[0]] = parseFloat(row.total) || 0; });
  const labels = ultimos7.map(d => d.label);
  const valores = ultimos7.map(d => mapa[d.isoDate] || 0);
  const clave = JSON.stringify([labels, valores]);

  useEffect(() => {
    let grafico = null;
    let vivo = true;
    const [etiquetas, datos] = JSON.parse(clave);
    import('chart.js/auto').then(({ default: Chart }) => {
      if (!vivo || !lienzo.current) return;
      const ctx = lienzo.current.getContext('2d');
      grafico = new Chart(ctx, {
        type: 'bar',
        data: {
          labels: etiquetas,
          datasets: [{
            label: 'S/. Ingresos',
            data: datos,
            backgroundColor: 'rgba(241, 146, 185, 0.85)',
            hoverBackgroundColor: '#f192b9',
            borderRadius: 6,
            maxBarThickness: 48
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: { callbacks: { label: (c) => 'S/. ' + c.parsed.y.toFixed(2) } }
          },
          scales: {
            y: { beginAtZero: true, ticks: { font: { weight: 'bold' }, callback: (v) => 'S/.' + v }, grid: { color: 'rgba(0,0,0,0.06)' } },
            x: { ticks: { font: { weight: 'bold', size: 11 } }, grid: { display: false } }
          }
        }
      });
    });
    return () => { vivo = false; if (grafico) grafico.destroy(); };
  }, [clave]);

  return <div style={{ position: 'relative', height: 260, width: '100%' }}><canvas id="chartIngresos" ref={lienzo}></canvas></div>;
}

// Color de la etiqueta de cada acción de la bitácora
const colorAccion = (accion) => (accion === 'LOGIN' ? 'bg-info text-dark' : accion === 'REGISTRO' ? 'bg-success' : accion === 'RECUPERACION' ? 'bg-warning text-dark' : 'bg-secondary');

// Códigos de la bitácora en palabras de recepción
const ACCIONES = {
  LOGIN: 'Inició sesión', LOGOUT: 'Cerró sesión', LOGIN_FALLIDO: 'Intento fallido', BLOQUEO: 'Cuenta bloqueada', RECUPERACION: 'Recuperó su clave',
  REGISTRO: 'Registro', CREACION: 'Nuevo registro', MODIFICACION: 'Cambio', ELIMINACION: 'Eliminó', ANULACION: 'Anuló', CIERRE_CAJA: 'Cierre de caja',
  CONSENTIMIENTO: 'Autorización', CONGELAMIENTO: 'Congelamiento', RECORDATORIO: 'Recordatorio enviado'
};
const textoAccion = (a) => ACCIONES[a] || String(a || '').toLowerCase().replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
const DESCRIPCIONES = { 'Inicio de sesión exitoso': 'Entró al sistema', 'Cerró sesión': 'Salió del sistema' };

export default function Dashboard({ sesion, ir }) {
  const [stats, setStats] = useState(null); // null = cargando
  const [actividades, setActividades] = useState(null);
  const [fallaActividad, setFallaActividad] = useState(false);
  const [vencen, setVencen] = useState(null); // null = no se muestra (sin permiso o sin datos)
  const [asistHoy, setAsistHoy] = useState(null);
  const puede = (modulo) => sesion.opciones === null || sesion.opciones.includes(modulo);
  const verReportes = puede('reportes');
  const verAsistencias = puede('asistencias');

  const cargarStats = useCallback(async () => {
    try {
      const data = await api('/api/dashboard/stats');
      if (data.success) setStats(data.stats);
      else console.error('Error al cargar estadísticas:', data.error);
    } catch (e) { console.error('Error al cargar el dashboard:', e); }
  }, []);
  const cargarBitacora = useCallback(async () => {
    try { setActividades(await api('/api/bitacora/reciente')); setFallaActividad(false); } catch (e) { console.error(e); setFallaActividad(true); }
  }, []);

  // Tarjetas extra: solo si el perfil tiene el módulo; si el servidor responde 403 u otro error, simplemente no se muestran
  const cargarExtras = useCallback(async () => {
    if (verReportes) {
      try { const d = await api('/api/reportes/por-vencer?dias=7'); setVencen(Array.isArray(d.filas) ? d.filas.length : null); } catch (e) { setVencen(null); }
    }
    if (verAsistencias) {
      try {
        const d = await api('/api/asistencias/hoy');
        setAsistHoy(Array.isArray(d) ? d.filter(a => a.estado === 'Ingreso Exitoso').length : null);
      } catch (e) { setAsistHoy(null); }
    }
  }, [verReportes, verAsistencias]);

  useEffect(() => { cargarStats(); cargarBitacora(); cargarExtras(); }, [cargarStats, cargarBitacora, cargarExtras]);
  useTiempoReal(['cuentas', 'productos', 'aforo'], () => { cargarStats(); cargarBitacora(); cargarExtras(); });

  // Tarjeta clicable: lleva al módulo (si el perfil no lo tiene, no se ve como botón)
  const tarjeta = (color, modulo, id, valor, texto, icono) => {
    const entra = puede(modulo);
    const abrir = () => ir(`/${modulo}`);
    return (
      <div className="col-6 col-lg-3">
        <div className={`card-box ${color} mb-3 card-enlace${entra ? ' dash-clicable' : ''}`}
          {...(entra ? { onClick: abrir, onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir(); } }, role: 'link', tabIndex: 0, title: `Ir a ${texto}` } : {})}>
          <h3 id={id}>{valor}</h3><p>{texto}</p><i className={`fas ${icono}`}></i>
        </div>
      </div>
    );
  };
  const ATAJOS = [
    { modulo: 'pagos', ruta: '/pagos', texto: 'Cobrar', icono: 'fa-cash-register' },
    { modulo: 'inscripcion', ruta: '/inscripcion', texto: 'Inscribir', icono: 'fa-user-plus' },
    { modulo: 'asistencias', ruta: '/asistencias', texto: 'Marcar asistencia', icono: 'fa-clipboard-check' },
    { modulo: 'caja', ruta: '/caja', texto: 'Cerrar caja', icono: 'fa-lock' }
  ].filter(a => puede(a.modulo));

  return (
    <Pagina titulo="Panel de Control" icono="fa-home" sesion={sesion} ir={ir} ayuda="El resumen del día. Toca una tarjeta para ir a ese módulo.">
      {/* Atajos a lo que más se hace en recepción */}
      {ATAJOS.length ? (
        <div className="dash-atajos mb-4" id="dash-atajos">
          {ATAJOS.map(a => (
            <button key={a.ruta} type="button" className="dash-atajo" onClick={() => ir(a.ruta)}>
              <i className={`fas ${a.icono}`}></i><span>{a.texto}</span>
            </button>
          ))}
        </div>
      ) : null}

      {/* Tarjetas de estadísticas */}
      <div className="row">
        {tarjeta('bg-color-1', 'usuarios', 'stat-usuarios', stats ? stats.usuariosActivos : '--', 'Usuarios Activos', 'fa-user-check')}
        {tarjeta('bg-color-2', 'pagos', 'stat-ingresos', stats ? 'S/. ' + Number(stats.ingresosHoy).toFixed(2) : '--', 'Ingresos Hoy', 'fa-chart-line')}
        {tarjeta('bg-color-3', 'clientes', 'stat-clientes', stats ? stats.clientesActivos : '--', 'Clientes Activos', 'fa-users')}
        {tarjeta('bg-color-4', 'productos', 'stat-productos', stats ? stats.productosBajos : '--', 'Productos Bajos', 'fa-exclamation-triangle')}
        {verReportes && vencen !== null ? tarjeta('bg-color-2', 'reportes', 'stat-vencen', vencen, 'Vencen esta semana', 'fa-hourglass-half') : null}
        {verAsistencias && asistHoy !== null ? tarjeta('bg-color-1', 'asistencias', 'stat-asistencias', asistHoy, 'Asistencias hoy', 'fa-clipboard-check') : null}
      </div>

      {/* Gráficos */}
      <div className="row mt-4">
        <div className="col-md-6">
          <div className="chart-container">
            <h5 className="fw-bold mb-1">Ingresos por Día</h5>
            <p className="text-muted small mb-3">Suma de pagos por día, últimos 7 días</p>
            {stats ? <GraficoIngresos ingresosSemana={stats.ingresosSemana} /> : <div style={{ position: 'relative', height: 260, width: '100%' }}></div>}
          </div>
        </div>
        <div className="col-md-6">
          <div className="chart-container" style={{ height: '100%', maxHeight: 335, overflowY: 'auto' }}>
            <h5 className="fw-bold mb-3"><i className="fas fa-user-plus me-2" style={{ color: 'var(--gf-pink)' }}></i>Nuevos Clientes</h5>
            <table className="table table-hover align-middle mb-0">
              <thead className="table-active">
                <tr><th style={{ color: '#333' }}>Nombre</th><th style={{ color: '#333' }}>Fecha</th><th style={{ color: '#333' }}>Estado</th></tr>
              </thead>
              <tbody id="tabla-nuevos-clientes">
                {stats === null ? <tr><td colSpan={3} className="text-center text-muted">Cargando...</td></tr>
                  : stats.nuevosClientes && stats.nuevosClientes.length > 0
                    ? stats.nuevosClientes.map((c, i) => (
                      <tr key={i}>
                        <td className="fw-bold">{c.nombre}</td>
                        <td className="text-muted" style={{ fontSize: '0.85rem' }}>{new Date(c.fecha_registro).toLocaleDateString('es-PE')}</td>
                        <td><span className={`badge ${c.estado === 'Activo' ? 'bg-success' : 'bg-danger'}`}>{c.estado}</span></td>
                      </tr>
                    ))
                    : <tr><td colSpan={3} className="text-center text-muted">Aún no hay clientas nuevas</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Actividad reciente (bitácora) */}
      <div className="row mt-4">
        <div className="col-12">
          <div className="table-container">
            <h5 className="fw-bold mb-3"><i className="fas fa-list me-2"></i>Actividad Reciente</h5>
            <div className="table-responsive">
              <table className="table table-hover align-middle">
                <thead><tr><th>Cuándo</th><th>Quién</th><th>Qué hizo</th><th>Detalle</th></tr></thead>
                <tbody id="tabla-bitacora">
                  {fallaActividad ? <tr><td colSpan={4} className="text-center text-danger">Error al cargar la actividad.</td></tr>
                    : actividades === null ? <tr><td colSpan={4} className="text-center">Cargando actividades...</td></tr>
                      : !actividades.length ? <tr><td colSpan={4} className="text-center">Todavía no hay actividad en las últimas 24 horas.</td></tr>
                        : actividades.map((a, i) => (
                          <tr key={i}>
                            <td className="text-nowrap">{new Date(a.fecha).toLocaleString('es-ES')}</td>
                            <td>{a.usuario || 'Sistema'}</td>
                            <td><span className={`badge ${colorAccion(a.accion)}`}>{textoAccion(a.accion)}</span></td>
                            <td>{DESCRIPCIONES[a.descripcion] || a.descripcion}</td>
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
