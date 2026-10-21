// =============================================
// GIRL FIT - Reportes
// =============================================
// Ingresos y asistencias por rango de fechas, retención de clientas, quiénes no renovaron, membresías por
// vencer (con recordatorio por correo) y clientas en riesgo. Cada reporte se exporta a Excel (CSV).
// Mismas rutas y mensajes que el módulo antiguo (frontend/panel/js/reportes.js).
import { useCallback, useEffect, useRef, useState } from 'react';
import Pagina from '../componentes/Pagina.jsx';
import { Kpi } from '../componentes/Varios.jsx';
import { api, fecha, soles } from '../nucleo/api';
import { error, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { hoyTexto } from '../nucleo/util';

// Estilos que el módulo antiguo traía dentro de su página (rep-card lo usan también los indicadores <Kpi>)
const ESTILOS = `
  .rep-card { border: none; border-radius: 12px; box-shadow: 0 2px 8px rgba(0,0,0,0.06); }
  .rep-card .valor { font-size: 1.5rem; font-weight: 700; }
`;

const ROSA = '#f192b9', ROSA_SUAVE = 'rgba(241, 146, 185, 0.25)', GRIS = '#6c757d';
const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];
const nombreMes = (m) => { const [a, n] = m.split('-').map(Number); return `${MESES[n - 1]} ${String(a).slice(2)}`; };

// Gráfico de Chart.js. Se hace aquí y no con <Grafico> (componentes/Varios.jsx) porque este lleva funciones en
// sus opciones (textos del tooltip) y <Grafico> las pierde al copiar la configuración como texto.
function GraficoRep({ id, config, alto }) {
  const lienzo = useRef(null);
  const ultima = useRef(config);
  ultima.current = config;
  const clave = JSON.stringify(config); // se vuelve a dibujar solo si cambian los datos
  useEffect(() => {
    let grafico = null;
    let vivo = true;
    import('chart.js/auto').then(({ default: Chart }) => {
      if (vivo) grafico = new Chart(lienzo.current, ultima.current);
    });
    return () => { vivo = false; if (grafico) grafico.destroy(); };
  }, [clave]);
  return <div style={{ position: 'relative', height: alto }}><canvas id={id} ref={lienzo}></canvas></div>;
}

// "dd/mm/aaaa hh:mm" a partir de "aaaa-mm-dd hh:mm:ss"
const fechaAviso = (t) => t.split(' ')[0].split('-').reverse().join('/') + ' ' + t.split(' ')[1];

// Descarga directa del CSV: el navegador envía la cookie de sesión
function exportar(reporte, { desde, hasta, agrupar, diasVencer, mesesRetencion, diasNoRenovaron, diasInactivas }) {
  const extra = reporte === 'por-vencer' ? `dias=${diasVencer}`
    : reporte === 'retencion' ? `meses=${mesesRetencion}`
      : reporte === 'no-renovaron' ? `dias=${diasNoRenovaron}`
        : reporte === 'inactivas' ? `dias=${diasInactivas}`
          : `desde=${desde}&hasta=${hasta}&agrupar=${agrupar}`;
  window.location.href = `/api/reportes/${reporte}/exportar?${extra}`;
}

// Fila de "sin datos" / error / datos de una tabla
function Filas({ lista, falla, columnas, vacio, centrar = true, children }) {
  if (falla) return <tr><td colSpan={columnas} className="text-danger">{falla}</td></tr>;
  if (!lista) return null;
  if (!lista.length) return <tr><td colSpan={columnas} className={`${centrar ? 'text-center ' : ''}text-muted`}>{vacio}</td></tr>;
  return lista.map(children);
}

const Contacto = ({ f }) => <td className="small">{f.telefono || '-'}<br />{f.correo || 'sin correo'}</td>;
const Clienta = ({ f }) => <td><strong>{f.nombre}</strong><div className="small text-muted">{f.documento || 'S/D'}</div></td>;

export default function Reportes({ sesion, ir }) {
  // Rango de fechas y agrupación de los ingresos
  const [rango, setRango] = useState(() => {
    const hoy = new Date();
    return { desde: hoyTexto(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 29)), hasta: hoyTexto(hoy) };
  });
  const [agrupar, setAgrupar] = useState('dia');
  // Selectores de cada bloque
  const [diasVencer, setDiasVencer] = useState('7');
  const [diasInactivas, setDiasInactivas] = useState('14');
  const [mesesRetencion, setMesesRetencion] = useState('6');
  const [diasNoRenovaron, setDiasNoRenovaron] = useState('60');

  // Datos de cada bloque ({ datos } o { falla }; null = cargando)
  const [ingresos, setIngresos] = useState(null);
  const [vencer, setVencer] = useState(null);
  const [inactivas, setInactivas] = useState(null);
  const [retencion, setRetencion] = useState(null);
  const [noRenovaron, setNoRenovaron] = useState(null);
  const [enviando, setEnviando] = useState([]); // membresías con recordatorio en camino

  // Valores vigentes para que el tiempo real vuelva a pedir con lo que la usuaria tiene en pantalla
  const actual = useRef({});
  actual.current = { ...rango, agrupar, diasVencer, diasInactivas, mesesRetencion, diasNoRenovaron };

  const cargarIngresos = useCallback(async (desde, hasta, agrupado) => {
    const q = `desde=${desde}&hasta=${hasta}`;
    try {
      const [ing, asis] = await Promise.all([
        api(`/api/reportes/ingresos?${q}&agrupar=${agrupado}`),
        api(`/api/reportes/asistencias?${q}`)
      ]);
      setIngresos({ ing, asis, agrupado });
    } catch (e) { setIngresos({ falla: e.message || 'Error cargando el reporte' }); }
  }, []);

  const cargarVencer = useCallback(async (dias) => {
    try { setVencer({ datos: (await api(`/api/reportes/por-vencer?dias=${dias}`)).filas }); } catch (e) { setVencer({ falla: e.message || 'Error cargando el reporte' }); }
  }, []);
  const cargarInactivas = useCallback(async (dias) => {
    try { setInactivas({ datos: (await api(`/api/reportes/inactivas?dias=${dias}`)).filas }); } catch (e) { setInactivas({ falla: e.message || 'Error cargando el reporte' }); }
  }, []);
  const cargarRetencion = useCallback(async (meses) => {
    try { setRetencion({ datos: await api(`/api/reportes/retencion?meses=${meses}`) }); } catch (e) { setRetencion({ falla: e.message || 'Error cargando el reporte' }); }
  }, []);
  const cargarNoRenovaron = useCallback(async (dias) => {
    try { setNoRenovaron({ datos: (await api(`/api/reportes/no-renovaron?dias=${dias}`)).filas }); } catch (e) { setNoRenovaron({ falla: e.message || 'Error cargando el reporte' }); }
  }, []);

  // Carga inicial y al cambiar cada selector (los ingresos solo al cambiar "Agrupar" o al pulsar Actualizar)
  useEffect(() => { cargarIngresos(actual.current.desde, actual.current.hasta, agrupar); }, [agrupar, cargarIngresos]);
  useEffect(() => { cargarVencer(diasVencer); }, [diasVencer, cargarVencer]);
  useEffect(() => { cargarInactivas(diasInactivas); }, [diasInactivas, cargarInactivas]);
  useEffect(() => { cargarRetencion(mesesRetencion); }, [mesesRetencion, cargarRetencion]);
  useEffect(() => { cargarNoRenovaron(diasNoRenovaron); }, [diasNoRenovaron, cargarNoRenovaron]);

  // Tiempo real: pagos, membresías, clientas y asistencias cambian el área "cuentas"; las ventas de la tienda, "productos"
  useTiempoReal(['cuentas', 'productos'], () => {
    const a = actual.current;
    cargarIngresos(a.desde, a.hasta, a.agrupar);
    cargarVencer(a.diasVencer);
    cargarInactivas(a.diasInactivas);
    cargarRetencion(a.mesesRetencion);
    cargarNoRenovaron(a.diasNoRenovaron);
  });

  function fijarRango(tipo) {
    const hoy = new Date();
    const desde = tipo === 'mes' ? new Date(hoy.getFullYear(), hoy.getMonth(), 1)
      : new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - (Number(tipo) - 1));
    const nuevo = { desde: hoyTexto(desde), hasta: hoyTexto(hoy) };
    setRango(nuevo);
    cargarIngresos(nuevo.desde, nuevo.hasta, agrupar);
  }

  async function recordar(membresiaId) {
    setEnviando(l => [...l, membresiaId]);
    try {
      await api(`/api/reportes/vencimientos/${membresiaId}/recordar`, { metodo: 'POST' });
      toast('Recordatorio enviado por correo');
      cargarVencer(diasVencer);
    } catch (e) {
      error('No se envió', e.message || 'No se pudo enviar');
    }
    setEnviando(l => l.filter(x => x !== membresiaId));
  }

  const descargar = (reporte) => exportar(reporte, actual.current);

  // ---------------- Ingresos y asistencias ----------------
  let kpis = null;
  let graficos = null;
  let porMetodo = null;
  let porTipo = null;
  if (ingresos && ingresos.ing) {
    const { ing, asis, agrupado } = ingresos;
    kpis = (
      <>
        <Kpi titulo="Ingresos cobrados" valor={soles(ing.resumen.total)} detalle={`${ing.resumen.cantidad} pago(s)`} icono="fa-coins" />
        <Kpi titulo="Pago promedio" valor={soles(ing.resumen.cantidad ? ing.resumen.total / ing.resumen.cantidad : 0)} detalle="lo que paga cada clienta por cobro" icono="fa-receipt" />
        <Kpi titulo="Asistencias" valor={Number(asis.resumen.ingresos || 0)} detalle={`${asis.resumen.clientas || 0} clienta(s) distintas`} icono="fa-door-open" />
        <Kpi titulo="Ingresos denegados" valor={Number(asis.resumen.denegados || 0)} detalle="membresía vencida o congelada" icono="fa-ban" />
      </>
    );
    const horas = Array.from({ length: 24 }, (_, h) => h).filter(h => h >= 5 && h <= 23);
    const porHora = Object.fromEntries(asis.porHora.map(h => [h.hora, Number(h.ingresos)]));
    graficos = {
      ingresos: {
        type: 'bar',
        data: {
          labels: ing.porPeriodo.map(p => agrupado === 'mes' ? p.periodo : fecha(p.periodo).slice(0, 5)),
          datasets: [{ label: 'Ingresos (S/)', data: ing.porPeriodo.map(p => Number(p.total)), backgroundColor: ROSA, borderRadius: 4 }]
        },
        options: { maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => soles(c.raw) } } }, scales: { y: { beginAtZero: true } } }
      },
      asistencias: {
        type: 'line',
        data: {
          labels: asis.porDia.map(d => fecha(d.dia).slice(0, 5)),
          datasets: [
            { label: 'Ingresos', data: asis.porDia.map(d => Number(d.ingresos)), borderColor: ROSA, backgroundColor: ROSA_SUAVE, fill: true, tension: 0.3 },
            { label: 'Denegados', data: asis.porDia.map(d => Number(d.denegados)), borderColor: GRIS, tension: 0.3 }
          ]
        },
        options: { maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
      },
      horas: {
        type: 'bar',
        data: { labels: horas.map(h => `${h}:00`), datasets: [{ label: 'Ingresos', data: horas.map(h => porHora[h] || 0), backgroundColor: ROSA, borderRadius: 4 }] },
        options: { maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
      }
    };
    const filas = (lista, clave) => (lista.length
      ? lista.map((r, i) => <tr key={i}><td>{r[clave] || '-'}</td><td className="text-end text-muted small">{r.cantidad}</td><td className="text-end fw-bold">{soles(r.total)}</td></tr>)
      : <tr><td className="text-muted">Sin ingresos en el rango</td></tr>);
    porMetodo = filas(ing.porMetodo, 'metodo');
    porTipo = filas(ing.porTipo, 'tipo');
  } else if (ingresos) {
    kpis = <div className="col-12"><div className="alert alert-danger mb-0">{ingresos.falla}</div></div>;
  }

  // ---------------- Retención ----------------
  let kpisRet = null;
  let graficoRet = null;
  if (retencion && retencion.datos) {
    const d = retencion.datos;
    const r = d.resumen;
    kpisRet = (
      <>
        <Kpi titulo="Tasa de renovación" valor={r.tasa === null ? '-' : `${r.tasa}%`} detalle={`${r.renovaron} de ${r.vencieron} renovaron`} icono="fa-redo-alt" />
        <Kpi titulo="No renovaron" valor={r.vencieron - r.renovaron} detalle={`en los últimos ${d.meses} meses`} icono="fa-user-minus" />
        <Kpi titulo="Clientas nuevas" valor={r.nuevas} detalle={`primera membresía en ${d.meses} meses`} icono="fa-user-plus" />
        <Kpi titulo="Activas hoy" valor={r.activas} detalle="con membresía vigente" icono="fa-users" />
      </>
    );
    graficoRet = {
      type: 'bar',
      data: {
        labels: d.porMes.map(m => nombreMes(m.mes)),
        datasets: [
          { label: 'Renovaron', data: d.porMes.map(m => m.renovaron), backgroundColor: ROSA, borderRadius: 4, stack: 'vencieron' },
          { label: 'No renovaron', data: d.porMes.map(m => m.no_renovaron), backgroundColor: 'rgba(108,117,125,0.35)', borderRadius: 4, stack: 'vencieron' },
          { label: 'Nuevas', data: d.porMes.map(m => m.nuevas), backgroundColor: 'rgba(46,158,107,0.6)', borderRadius: 4, stack: 'nuevas' }
        ]
      },
      options: {
        maintainAspectRatio: false,
        scales: { y: { beginAtZero: true, ticks: { precision: 0 }, title: { display: true, text: 'Clientas' } } },
        plugins: { tooltip: { callbacks: { footer: (items) => { const m = d.porMes[items[0].dataIndex]; return m.tasa === null ? 'Sin vencimientos ese mes' : `Tasa de renovación: ${m.tasa}%`; } } } }
      }
    };
  } else if (retencion) {
    kpisRet = <div className="col-12 text-danger">{retencion.falla}</div>;
  }

  return (
    <Pagina titulo="Reportes" icono="fa-chart-line" sesion={sesion} ir={ir}>
      <style>{ESTILOS}</style>

      <div className="table-container mb-3">
        <form id="formRango" className="row g-2 align-items-end" onSubmit={(e) => { e.preventDefault(); cargarIngresos(rango.desde, rango.hasta, agrupar); }}>
          <div className="col-md-3"><label className="form-label small fw-bold">Desde</label><input type="date" className="form-control form-control-sm" id="rep_desde" value={rango.desde} onChange={(e) => setRango(r => ({ ...r, desde: e.target.value }))} /></div>
          <div className="col-md-3"><label className="form-label small fw-bold">Hasta</label><input type="date" className="form-control form-control-sm" id="rep_hasta" value={rango.hasta} onChange={(e) => setRango(r => ({ ...r, hasta: e.target.value }))} /></div>
          <div className="col-md-2"><label className="form-label small fw-bold">Agrupar ingresos</label>
            <select className="form-select form-select-sm" id="rep_agrupar" value={agrupar} onChange={(e) => setAgrupar(e.target.value)}><option value="dia">Por día</option><option value="mes">Por mes</option></select></div>
          <div className="col-md-4 d-flex gap-2">
            <button type="submit" className="btn btn-gym btn-sm fw-bold"><i className="fas fa-sync-alt me-1"></i> Actualizar</button>
            <div className="btn-group btn-group-sm" role="group">
              <button type="button" className="btn btn-outline-secondary" onClick={() => fijarRango('7')}>7 días</button>
              <button type="button" className="btn btn-outline-secondary" onClick={() => fijarRango('30')}>30 días</button>
              <button type="button" className="btn btn-outline-secondary" onClick={() => fijarRango('mes')}>Este mes</button>
            </div>
          </div>
        </form>
      </div>

      <div className="row g-3 mb-3" id="rep_kpis">{kpis}</div>

      <div className="row g-3 mb-3">
        <div className="col-lg-8">
          <div className="table-container h-100">
            <div className="d-flex justify-content-between align-items-center mb-2">
              <h6 className="fw-bold m-0"><i className="fas fa-coins me-2"></i>Ingresos cobrados</h6>
              <button type="button" className="btn btn-outline-success btn-sm" onClick={() => descargar('ingresos')}><i className="fas fa-file-csv me-1"></i> Excel</button>
            </div>
            {graficos ? <GraficoRep id="grafico_ingresos" config={graficos.ingresos} alto={280} /> : <div style={{ height: 280 }}></div>}
          </div>
        </div>
        <div className="col-lg-4">
          <div className="table-container h-100">
            <h6 className="fw-bold mb-2"><i className="fas fa-wallet me-2"></i>Por método y por tipo</h6>
            <table className="table table-sm mb-3"><tbody id="rep_por_metodo">{porMetodo}</tbody></table>
            <table className="table table-sm mb-0"><tbody id="rep_por_tipo">{porTipo}</tbody></table>
          </div>
        </div>
      </div>

      <div className="row g-3 mb-3">
        <div className="col-lg-6">
          <div className="table-container h-100">
            <div className="d-flex justify-content-between align-items-center mb-2">
              <h6 className="fw-bold m-0"><i className="fas fa-calendar-check me-2"></i>Asistencias por día</h6>
              <button type="button" className="btn btn-outline-success btn-sm" onClick={() => descargar('asistencias')}><i className="fas fa-file-csv me-1"></i> Excel</button>
            </div>
            {graficos ? <GraficoRep id="grafico_asistencias" config={graficos.asistencias} alto={240} /> : <div style={{ height: 240 }}></div>}
          </div>
        </div>
        <div className="col-lg-6">
          <div className="table-container h-100">
            <h6 className="fw-bold mb-2"><i className="fas fa-clock me-2"></i>Horas de mayor afluencia</h6>
            {graficos ? <GraficoRep id="grafico_horas" config={graficos.horas} alto={240} /> : <div style={{ height: 240 }}></div>}
          </div>
        </div>
      </div>

      {/* Retención: renovaciones, clientas nuevas y quiénes no renovaron */}
      <div className="table-container mb-3">
        <div className="d-flex flex-wrap gap-2 justify-content-between align-items-center mb-2">
          <h6 className="fw-bold m-0"><i className="fas fa-redo-alt me-2"></i>Retención <small className="text-muted fw-normal">(renovó = nueva membresía hasta 15 días después de vencer)</small></h6>
          <div className="d-flex gap-2 align-items-center">
            <select className="form-select form-select-sm w-auto" id="rep_meses_retencion" value={mesesRetencion} onChange={(e) => setMesesRetencion(e.target.value)}><option value="3">Últimos 3 meses</option><option value="6">Últimos 6 meses</option><option value="12">Últimos 12 meses</option></select>
            <button type="button" className="btn btn-outline-success btn-sm" onClick={() => descargar('retencion')}><i className="fas fa-file-csv me-1"></i> Excel</button>
          </div>
        </div>
        <div className="row g-3 mb-2" id="rep_kpis_retencion">{kpisRet}</div>
        {graficoRet ? <GraficoRep id="grafico_retencion" config={graficoRet} alto={260} /> : <div style={{ height: 260 }}></div>}
      </div>

      <div className="table-container mb-3">
        <div className="d-flex flex-wrap gap-2 justify-content-between align-items-center mb-2">
          <h6 className="fw-bold m-0"><i className="fas fa-user-minus me-2"></i>No renovaron <small className="text-muted fw-normal">(para llamarlas)</small></h6>
          <div className="d-flex gap-2 align-items-center">
            <select className="form-select form-select-sm w-auto" id="rep_dias_no_renovaron" value={diasNoRenovaron} onChange={(e) => setDiasNoRenovaron(e.target.value)}><option value="30">Vencieron hace 30 días o menos</option><option value="60">Hace 60 días o menos</option><option value="90">Hace 90 días o menos</option></select>
            <button type="button" className="btn btn-outline-success btn-sm" onClick={() => descargar('no-renovaron')}><i className="fas fa-file-csv me-1"></i> Excel</button>
          </div>
        </div>
        <div className="table-responsive"><table className="table table-hover align-middle mb-0">
          <thead className="table-active"><tr><th>Clienta</th><th>Contacto</th><th>Última membresía</th><th>Venció</th><th>Asistencias</th></tr></thead>
          <tbody id="rep_tabla_no_renovaron">
            <Filas lista={noRenovaron && noRenovaron.datos} falla={noRenovaron && noRenovaron.falla} columnas={5} vacio="Nadie dejó vencer su membresía en ese periodo">
              {(f, i) => (
                <tr key={i}>
                  <Clienta f={f} />
                  <Contacto f={f} />
                  <td>{f.tipo || '-'}</td>
                  <td>{fecha(f.vencio)} <span className="badge bg-secondary">hace {f.dias} días</span></td>
                  <td>{f.asistencias}</td>
                </tr>
              )}
            </Filas>
          </tbody>
        </table></div>
      </div>

      <div className="table-container mb-3">
        <div className="d-flex flex-wrap gap-2 justify-content-between align-items-center mb-2">
          <h6 className="fw-bold m-0"><i className="fas fa-hourglass-half me-2"></i>Membresías por vencer <small className="text-muted fw-normal">(sin renovación)</small></h6>
          <div className="d-flex gap-2 align-items-center">
            <select className="form-select form-select-sm w-auto" id="rep_dias_vencer" value={diasVencer} onChange={(e) => setDiasVencer(e.target.value)}><option value="3">Próximos 3 días</option><option value="7">Próximos 7 días</option><option value="15">Próximos 15 días</option><option value="30">Próximos 30 días</option></select>
            <button type="button" className="btn btn-outline-success btn-sm" onClick={() => descargar('por-vencer')}><i className="fas fa-file-csv me-1"></i> Excel</button>
          </div>
        </div>
        <div className="table-responsive"><table className="table table-hover align-middle mb-0">
          <thead className="table-active"><tr><th>Clienta</th><th>Contacto</th><th>Membresía</th><th>Vence</th><th>Último aviso</th><th></th></tr></thead>
          <tbody id="rep_tabla_vencer">
            <Filas lista={vencer && vencer.datos} falla={vencer && vencer.falla} columnas={6} vacio="Ninguna membresía por vencer sin renovar">
              {(f) => (
                <tr key={f.membresia_id}>
                  <Clienta f={f} />
                  <Contacto f={f} />
                  <td>{f.tipo}</td>
                  <td><strong>{fecha(f.vence)}</strong><div className={`small ${f.dias_restantes <= 1 ? 'text-danger' : 'text-muted'}`}>{f.dias_restantes <= 0 ? 'vence hoy' : f.dias_restantes === 1 ? 'mañana' : 'en ' + f.dias_restantes + ' días'}</div></td>
                  <td className="small">{f.ultimo_aviso ? fechaAviso(f.ultimo_aviso) : <span className="text-muted">—</span>}</td>
                  <td className="text-nowrap">
                    {f.correo ? <button type="button" className="btn btn-sm btn-outline-primary" title="Enviar recordatorio por correo" disabled={enviando.includes(f.membresia_id)} onClick={() => recordar(f.membresia_id)}><i className="fas fa-envelope"></i> Recordar</button> : null}{' '}
                    <a className="btn btn-sm btn-outline-success" href={`/pagos?renovar=${f.cliente_id}`} onClick={(e) => { e.preventDefault(); ir(`/pagos?renovar=${f.cliente_id}`); }}><i className="fas fa-sync-alt"></i> Renovar</a>
                  </td>
                </tr>
              )}
            </Filas>
          </tbody>
        </table></div>
      </div>

      <div className="table-container">
        <div className="d-flex flex-wrap gap-2 justify-content-between align-items-center mb-2">
          <h6 className="fw-bold m-0"><i className="fas fa-user-clock me-2"></i>En riesgo: tienen membresía pero no vienen</h6>
          <div className="d-flex gap-2 align-items-center">
            <select className="form-select form-select-sm w-auto" id="rep_dias_inactivas" value={diasInactivas} onChange={(e) => setDiasInactivas(e.target.value)}><option value="7">Hace 7+ días</option><option value="14">Hace 14+ días</option><option value="30">Hace 30+ días</option></select>
            <button type="button" className="btn btn-outline-success btn-sm" onClick={() => descargar('inactivas')}><i className="fas fa-file-csv me-1"></i> Excel</button>
          </div>
        </div>
        <div className="table-responsive"><table className="table table-hover align-middle mb-0">
          <thead className="table-active"><tr><th>Clienta</th><th>Contacto</th><th>Membresía vence</th><th>Última asistencia</th></tr></thead>
          <tbody id="rep_tabla_inactivas">
            <Filas lista={inactivas && inactivas.datos} falla={inactivas && inactivas.falla} columnas={4} vacio="Todas las clientas con membresía vienen con regularidad">
              {(f, i) => (
                <tr key={i}>
                  <Clienta f={f} />
                  <Contacto f={f} />
                  <td>{fecha(f.vence)}</td>
                  <td>{f.ultima_asistencia ? <>{fecha(f.ultima_asistencia)} <span className="badge bg-warning text-dark">hace {f.dias_sin_venir} días</span></> : <span className="badge bg-danger">Nunca vino</span>}</td>
                </tr>
              )}
            </Filas>
          </tbody>
        </table></div>
      </div>
    </Pagina>
  );
}
