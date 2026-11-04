// =============================================
// GIRL FIT - Reportes
// =============================================
// Pensado para leerse de un vistazo:
//   - Período en un toque (Hoy, 7 días, 30 días, Este mes, Mes pasado o Personalizado); se aplica solo.
//   - Cada indicador se compara con el período anterior del mismo largo (▲ / ▼).
//   - 3 pestañas: Resumen (ingresos y asistencias), Clientas (retención) y Por contactar (por vencer, no
//     renovaron y en riesgo), con un contador y botones de WhatsApp, correo y Renovar.
// Mismas rutas de la API y exportación a Excel (CSV) que antes.
import { useCallback, useEffect, useRef, useState } from 'react';
import Pagina from '../componentes/Pagina.jsx';
import { Kpi } from '../componentes/Varios.jsx';
import { api, fecha, soles } from '../nucleo/api';
import { error, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { hoyTexto } from '../nucleo/util';
import './Reportes.css';
import { NombrePersona } from '../componentes/Ui.jsx';
import { ControlesPagina, usePaginaLocal } from '../componentes/Paginado.jsx';
import { rangoFecha } from '../nucleo/fechas';

const ROSA = '#f192b9', ROSA_SUAVE = 'rgba(241, 146, 185, 0.25)', GRIS = '#6c757d';
const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];
const nombreMes = (m) => { const [a, n] = m.split('-').map(Number); return `${MESES[n - 1]} ${String(a).slice(2)}`; };
const DIA = 24 * 60 * 60 * 1000;
const aFecha = (t) => { const [a, m, d] = t.split('-').map(Number); return new Date(a, m - 1, d); };
const sumarDias = (t, n) => hoyTexto(new Date(aFecha(t).getTime() + n * DIA));
const diasEntre = (desde, hasta) => Math.round((aFecha(hasta) - aFecha(desde)) / DIA) + 1;

// Períodos rápidos
const PERIODOS = [['hoy', 'Hoy'], ['7', '7 días'], ['30', '30 días'], ['mes', 'Este mes'], ['mes_pasado', 'Mes pasado'], ['otro', 'Personalizado']];
function rangoDe(tipo) {
  const hoy = new Date();
  if (tipo === 'hoy') return { desde: hoyTexto(hoy), hasta: hoyTexto(hoy) };
  if (tipo === 'mes') return { desde: hoyTexto(new Date(hoy.getFullYear(), hoy.getMonth(), 1)), hasta: hoyTexto(hoy) };
  if (tipo === 'mes_pasado') return { desde: hoyTexto(new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1)), hasta: hoyTexto(new Date(hoy.getFullYear(), hoy.getMonth(), 0)) };
  return { desde: hoyTexto(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - (Number(tipo) - 1))), hasta: hoyTexto(hoy) };
}
// El período anterior del mismo largo (para comparar)
function anterior({ desde, hasta }) {
  const n = diasEntre(desde, hasta);
  return { desde: sumarDias(desde, -n), hasta: sumarDias(desde, -1) };
}

// "▲ 12% vs. período anterior" (verde si mejora, rojo si empeora; "malo" invierte los colores)
function Comparacion({ actual, previo, malo = false }) {
  if (previo === null || previo === undefined) return null;
  if (!previo) return actual ? <span className="rep-comp neutro">nuevo frente al período anterior</span> : null;
  const cambio = Math.round(((actual - previo) / previo) * 100);
  if (cambio === 0) return <span className="rep-comp neutro">igual que el período anterior</span>;
  const sube = cambio > 0;
  const bueno = malo ? !sube : sube;
  return <span className={`rep-comp ${bueno ? 'bien' : 'mal'}`}>{sube ? '▲' : '▼'} {Math.abs(cambio)}% vs. período anterior</span>;
}

// Gráfico de Chart.js (con funciones en sus opciones: textos del tooltip)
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
const BotonExcel = ({ onClick }) => <button type="button" className="btn btn-outline-success btn-sm" onClick={onClick} title="Descargar en Excel"><i className="fas fa-file-excel me-1"></i>Excel</button>;

// De a 10 por página: los controles van en una última fila de la tabla
function Filas({ lista, falla, columnas, vacio, children }) {
  const pagina = usePaginaLocal(lista);
  if (falla) return <tr><td colSpan={columnas} className="text-danger">{falla}</td></tr>;
  if (!lista) return <tr><td colSpan={columnas} className="text-center text-muted">Cargando…</td></tr>;
  if (!lista.length) return <tr><td colSpan={columnas} className="text-center text-muted py-3"><i className="fas fa-check-circle text-success me-1"></i>{vacio}</td></tr>;
  return (
    <>
      {pagina.filas.map(children)}
      {pagina.datos.paginas > 1 ? <tr className="fila-paginas"><td colSpan={columnas} className="border-0 pt-0"><ControlesPagina lista={pagina} /></td></tr> : null}
    </>
  );
}

// WhatsApp con un mensaje listo (el celular peruano lleva el 51 delante)
function enlaceWhatsApp(telefono, texto) {
  const n = String(telefono || '').replace(/\D/g, '');
  if (!/^9\d{8}$/.test(n)) return null;
  return `https://wa.me/51${n}?text=${encodeURIComponent(texto)}`;
}
const primerNombre = (n) => String(n || '').trim().split(/\s+/)[0] || '';

function Clienta({ f }) {
  return <td><NombrePersona nombre={f.nombre} /><div className="small text-muted">{f.telefono || 'sin celular'}{f.correo ? ` · ${f.correo}` : ''}</div></td>;
}
function Contactar({ f, mensaje, children }) {
  const wa = enlaceWhatsApp(f.telefono, mensaje);
  return (
    <td className="text-nowrap text-end">
      {wa ? <a className="btn btn-sm btn-success me-1" href={wa} target="_blank" rel="noopener noreferrer" title="Escribir por WhatsApp"><i className="fab fa-whatsapp"></i> WhatsApp</a> : null}
      {children}
    </td>
  );
}

export default function Reportes({ sesion, ir }) {
  const [pestana, setPestana] = useState('resumen');
  const [periodo, setPeriodo] = useState('30');
  const [rango, setRango] = useState(() => rangoDe('30'));
  const [agrupar, setAgrupar] = useState('dia');
  const [diasVencer, setDiasVencer] = useState('7');
  const [diasInactivas, setDiasInactivas] = useState('14');
  const [mesesRetencion, setMesesRetencion] = useState('6');
  const [diasNoRenovaron, setDiasNoRenovaron] = useState('60');

  const [ingresos, setIngresos] = useState(null);   // { ing, asis, previo: { ing, asis } } o { falla }
  const [vencer, setVencer] = useState(null);
  const [inactivas, setInactivas] = useState(null);
  const [retencion, setRetencion] = useState(null);
  const [noRenovaron, setNoRenovaron] = useState(null);
  const [enviando, setEnviando] = useState([]);

  const actual = useRef({});
  actual.current = { ...rango, agrupar, diasVencer, diasInactivas, mesesRetencion, diasNoRenovaron };

  const cargarIngresos = useCallback(async (desde, hasta, agrupado) => {
    if (!desde || !hasta || desde > hasta) return;
    const p = anterior({ desde, hasta });
    try {
      const [ing, asis, ingPrevio, asisPrevio] = await Promise.all([
        api(`/api/reportes/ingresos?desde=${desde}&hasta=${hasta}&agrupar=${agrupado}`),
        api(`/api/reportes/asistencias?desde=${desde}&hasta=${hasta}`),
        api(`/api/reportes/ingresos?desde=${p.desde}&hasta=${p.hasta}&agrupar=${agrupado}`),
        api(`/api/reportes/asistencias?desde=${p.desde}&hasta=${p.hasta}`)
      ]);
      setIngresos({ ing, asis, previo: { ing: ingPrevio, asis: asisPrevio }, agrupado });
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

  // Todo se aplica solo al cambiar (sin botón Actualizar)
  useEffect(() => { cargarIngresos(rango.desde, rango.hasta, agrupar); }, [rango, agrupar, cargarIngresos]);
  useEffect(() => { cargarVencer(diasVencer); }, [diasVencer, cargarVencer]);
  useEffect(() => { cargarInactivas(diasInactivas); }, [diasInactivas, cargarInactivas]);
  useEffect(() => { cargarRetencion(mesesRetencion); }, [mesesRetencion, cargarRetencion]);
  useEffect(() => { cargarNoRenovaron(diasNoRenovaron); }, [diasNoRenovaron, cargarNoRenovaron]);

  useTiempoReal(['cuentas', 'productos'], () => {
    const a = actual.current;
    cargarIngresos(a.desde, a.hasta, a.agrupar);
    cargarVencer(a.diasVencer);
    cargarInactivas(a.diasInactivas);
    cargarRetencion(a.mesesRetencion);
    cargarNoRenovaron(a.diasNoRenovaron);
  });

  function elegirPeriodo(tipo) {
    setPeriodo(tipo);
    if (tipo === 'otro') return;
    const r = rangoDe(tipo);
    setRango(r);
    setAgrupar(diasEntre(r.desde, r.hasta) > 62 ? 'mes' : 'dia');
  }

  async function recordar(membresiaId) {
    setEnviando(l => [...l, membresiaId]);
    try {
      await api(`/api/reportes/vencimientos/${membresiaId}/recordar`, { metodo: 'POST' });
      toast('Recordatorio enviado por correo');
      cargarVencer(diasVencer);
    } catch (e) { error('No se envió', e.message || 'No se pudo enviar'); }
    setEnviando(l => l.filter(x => x !== membresiaId));
  }
  const descargar = (reporte) => exportar(reporte, actual.current);

  // ---------------- Resumen: ingresos y asistencias ----------------
  let kpis = null, graficos = null, porMetodo = null, porTipo = null, horaPico = null;
  if (ingresos && ingresos.ing) {
    const { ing, asis, previo, agrupado } = ingresos;
    const promedio = (r) => (r.cantidad ? r.total / r.cantidad : 0);
    kpis = (
      <>
        <Kpi titulo="Ingresos cobrados" valor={soles(ing.resumen.total)} icono="fa-coins"
          detalle={<>{ing.resumen.cantidad} pago(s)<br /><Comparacion actual={Number(ing.resumen.total)} previo={Number(previo.ing.resumen.total)} /></>} />
        <Kpi titulo="Pago promedio" valor={soles(promedio(ing.resumen))} icono="fa-receipt"
          detalle={<>lo que paga cada clienta por cobro<br /><Comparacion actual={promedio(ing.resumen)} previo={promedio(previo.ing.resumen)} /></>} />
        <Kpi titulo="Asistencias" valor={Number(asis.resumen.ingresos || 0)} icono="fa-door-open" color="#198754"
          detalle={<>{asis.resumen.clientas || 0} clienta(s) distintas<br /><Comparacion actual={Number(asis.resumen.ingresos || 0)} previo={Number(previo.asis.resumen.ingresos || 0)} /></>} />
        <Kpi titulo="Ingresos denegados" valor={Number(asis.resumen.denegados || 0)} icono="fa-ban" color="#dc3545"
          detalle={<>membresía vencida o congelada<br /><Comparacion actual={Number(asis.resumen.denegados || 0)} previo={Number(previo.asis.resumen.denegados || 0)} malo /></>} />
      </>
    );
    const horas = Array.from({ length: 19 }, (_, i) => i + 5); // 5:00 a 23:00
    const porHora = Object.fromEntries(asis.porHora.map(h => [h.hora, Number(h.ingresos)]));
    const pico = horas.reduce((m, h) => ((porHora[h] || 0) > (porHora[m] || 0) ? h : m), horas[0]);
    horaPico = porHora[pico] ? `${pico}:00 a ${pico + 1}:00` : null;
    graficos = {
      ingresos: {
        type: 'bar',
        data: {
          labels: ing.porPeriodo.map(p => agrupado === 'mes' ? nombreMes(p.periodo) : fecha(p.periodo).slice(0, 5)),
          datasets: [{ label: 'Ingresos (S/)', data: ing.porPeriodo.map(p => Number(p.total)), backgroundColor: ROSA, borderRadius: 4 }]
        },
        options: { maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => soles(c.raw) } } }, scales: { y: { beginAtZero: true } } }
      },
      asistencias: {
        type: 'line',
        data: {
          labels: asis.porDia.map(d => fecha(d.dia).slice(0, 5)),
          datasets: [
            { label: 'Ingresaron', data: asis.porDia.map(d => Number(d.ingresos)), borderColor: ROSA, backgroundColor: ROSA_SUAVE, fill: true, tension: 0.3 },
            { label: 'Denegados', data: asis.porDia.map(d => Number(d.denegados)), borderColor: GRIS, tension: 0.3 }
          ]
        },
        options: { maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
      },
      horas: {
        type: 'bar',
        data: { labels: horas.map(h => `${h}:00`), datasets: [{ label: 'Ingresos', data: horas.map(h => porHora[h] || 0), backgroundColor: horas.map(h => (h === pico && porHora[h] ? '#8A2F57' : ROSA)), borderRadius: 4 }] },
        options: { maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
      }
    };
    const total = Number(ing.resumen.total) || 0;
    const barras = (lista, clave, vacio) => (lista.length ? lista.map((r, i) => (
      <div key={i} className="rep-barra-fila">
        <div className="d-flex justify-content-between small"><span>{r[clave] || '-'} <span className="text-muted">({r.cantidad})</span></span><strong>{soles(r.total)}</strong></div>
        <div className="rep-barra"><div style={{ width: `${total ? Math.round(Number(r.total) * 100 / total) : 0}%` }}></div></div>
      </div>
    )) : <p className="text-muted small mb-0">{vacio}</p>);
    porMetodo = barras(ing.porMetodo, 'metodo', 'Sin ingresos en el período');
    porTipo = barras(ing.porTipo, 'tipo', 'Sin ingresos en el período');
  } else if (ingresos) {
    kpis = <div className="col-12"><div className="alert alert-danger mb-0">{ingresos.falla}</div></div>;
  }

  // ---------------- Clientas: retención ----------------
  let kpisRet = null, graficoRet = null;
  if (retencion && retencion.datos) {
    const d = retencion.datos;
    const r = d.resumen;
    kpisRet = (
      <>
        <Kpi titulo="Tasa de renovación" valor={r.tasa === null ? '-' : `${r.tasa}%`} detalle={`${r.renovaron} de ${r.vencieron} renovaron`} icono="fa-redo-alt" />
        <Kpi titulo="No renovaron" valor={r.vencieron - r.renovaron} detalle={`en los últimos ${d.meses} meses`} icono="fa-user-minus" color="#dc3545" />
        <Kpi titulo="Clientas nuevas" valor={r.nuevas} detalle={`primera membresía en ${d.meses} meses`} icono="fa-user-plus" color="#198754" />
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

  const cuantos = (x) => (x && x.datos ? x.datos.length : 0);
  const porContactar = cuantos(vencer) + cuantos(noRenovaron) + cuantos(inactivas);
  const PESTANAS = [
    ['resumen', 'fa-chart-pie', 'Resumen', null],
    ['clientas', 'fa-users', 'Clientas', null],
    ['contactar', 'fa-phone-alt', 'Por contactar', porContactar]
  ];

  return (
    <Pagina titulo="Reportes" icono="fa-chart-line" sesion={sesion} ir={ir}>
      {/* Pestañas */}
      <ul className="nav nav-pills rep-pestanas mb-3" role="tablist">
        {PESTANAS.map(([id, icono, texto, n]) => (
          <li key={id} className="nav-item" role="presentation">
            <button type="button" role="tab" aria-selected={pestana === id} className={`nav-link${pestana === id ? ' active' : ''}`} onClick={() => setPestana(id)}>
              <i className={`fas ${icono} me-2`}></i>{texto}{n ? <span className="badge rounded-pill text-bg-danger ms-2">{n}</span> : null}
            </button>
          </li>
        ))}
      </ul>

      {/* ---------- Resumen ---------- */}
      <div hidden={pestana !== 'resumen'}>
        <div className="table-container mb-3">
          <div className="d-flex flex-wrap align-items-center gap-2" id="formRango">
            <span className="small fw-bold text-muted me-1">Período:</span>
            <div className="btn-group btn-group-sm flex-wrap" role="group" aria-label="Período">
              {PERIODOS.map(([id, texto]) => (
                <button key={id} type="button" className={`btn btn-outline-secondary${periodo === id ? ' active' : ''}`} onClick={() => elegirPeriodo(id)}>{texto}</button>
              ))}
            </div>
            {periodo === 'otro' ? (
              <div className="d-flex align-items-center gap-2">
                <input type="date" {...rangoFecha('filtro')} className="form-control form-control-sm" id="rep_desde" aria-label="Desde" value={rango.desde} max={rango.hasta} onChange={(e) => e.target.value && setRango(r => ({ ...r, desde: e.target.value }))} />
                <span className="text-muted small">a</span>
                <input type="date" {...rangoFecha('filtro')} className="form-control form-control-sm" id="rep_hasta" aria-label="Hasta" value={rango.hasta} min={rango.desde} max={hoyTexto()} onChange={(e) => e.target.value && setRango(r => ({ ...r, hasta: e.target.value }))} />
              </div>
            ) : <span className="small text-muted">{fecha(rango.desde)}{rango.desde !== rango.hasta ? ` al ${fecha(rango.hasta)}` : ''}</span>}
            <div className="ms-auto d-flex align-items-center gap-2">
              <label className="small text-muted mb-0" htmlFor="rep_agrupar">Ver por</label>
              <select className="form-select form-select-sm w-auto" id="rep_agrupar" value={agrupar} onChange={(e) => setAgrupar(e.target.value)}><option value="dia">día</option><option value="mes">mes</option></select>
            </div>
          </div>
        </div>

        <div className="row g-3 mb-3" id="rep_kpis">{kpis}</div>

        <div className="row g-3 mb-3">
          <div className="col-lg-8">
            <div className="table-container h-100">
              <div className="d-flex justify-content-between align-items-center mb-1">
                <h6 className="fw-bold m-0"><i className="fas fa-coins me-2"></i>Ingresos cobrados</h6>
                <BotonExcel onClick={() => descargar('ingresos')} />
              </div>
              <p className="small text-muted mb-2">Cuánto se cobró cada {agrupar === 'mes' ? 'mes' : 'día'} (pagos anulados no cuentan).</p>
              {graficos ? <GraficoRep id="grafico_ingresos" config={graficos.ingresos} alto={260} /> : <div style={{ height: 260 }}></div>}
            </div>
          </div>
          <div className="col-lg-4">
            <div className="table-container h-100">
              <h6 className="fw-bold mb-2"><i className="fas fa-wallet me-2"></i>¿Cómo pagaron?</h6>
              <div id="rep_por_metodo" className="mb-3">{porMetodo}</div>
              <h6 className="fw-bold mb-2"><i className="fas fa-tags me-2"></i>¿Por qué pagaron?</h6>
              <div id="rep_por_tipo">{porTipo}</div>
            </div>
          </div>
        </div>

        <div className="row g-3">
          <div className="col-lg-6">
            <div className="table-container h-100">
              <div className="d-flex justify-content-between align-items-center mb-1">
                <h6 className="fw-bold m-0"><i className="fas fa-calendar-check me-2"></i>Asistencias por día</h6>
                <BotonExcel onClick={() => descargar('asistencias')} />
              </div>
              <p className="small text-muted mb-2">Ingresos al gimnasio. "Denegados": llegaron con la membresía vencida o congelada.</p>
              {graficos ? <GraficoRep id="grafico_asistencias" config={graficos.asistencias} alto={230} /> : <div style={{ height: 230 }}></div>}
            </div>
          </div>
          <div className="col-lg-6">
            <div className="table-container h-100">
              <h6 className="fw-bold mb-1"><i className="fas fa-clock me-2"></i>Horas con más gente</h6>
              <p className="small text-muted mb-2">{horaPico ? <>La hora más concurrida es <b>{horaPico}</b> (en oscuro).</> : 'Aún no hay ingresos en el período.'}</p>
              {graficos ? <GraficoRep id="grafico_horas" config={graficos.horas} alto={230} /> : <div style={{ height: 230 }}></div>}
            </div>
          </div>
        </div>
      </div>

      {/* ---------- Clientas ---------- */}
      <div hidden={pestana !== 'clientas'}>
        <div className="table-container">
          <div className="d-flex flex-wrap gap-2 justify-content-between align-items-center mb-1">
            <h6 className="fw-bold m-0"><i className="fas fa-redo-alt me-2"></i>¿Las clientas renuevan?</h6>
            <div className="d-flex gap-2 align-items-center">
              <select className="form-select form-select-sm w-auto" id="rep_meses_retencion" value={mesesRetencion} onChange={(e) => setMesesRetencion(e.target.value)}><option value="3">Últimos 3 meses</option><option value="6">Últimos 6 meses</option><option value="12">Últimos 12 meses</option></select>
              <BotonExcel onClick={() => descargar('retencion')} />
            </div>
          </div>
          <p className="small text-muted mb-3">Cuenta como <b>renovó</b> si sacó una nueva membresía hasta 15 días después de que venciera la anterior.</p>
          <div className="row g-3 mb-3" id="rep_kpis_retencion">{kpisRet}</div>
          {graficoRet ? <GraficoRep id="grafico_retencion" config={graficoRet} alto={260} /> : <div style={{ height: 260 }}></div>}
        </div>
      </div>

      {/* ---------- Por contactar ---------- */}
      <div hidden={pestana !== 'contactar'}>
        <div className="table-container mb-3">
          <div className="d-flex flex-wrap gap-2 justify-content-between align-items-center mb-1">
            <h6 className="fw-bold m-0"><i className="fas fa-hourglass-half me-2 text-warning"></i>Su membresía está por vencer <span className="badge rounded-pill text-bg-warning">{cuantos(vencer)}</span></h6>
            <div className="d-flex gap-2 align-items-center">
              <select className="form-select form-select-sm w-auto" id="rep_dias_vencer" value={diasVencer} onChange={(e) => setDiasVencer(e.target.value)}><option value="3">Próximos 3 días</option><option value="7">Próximos 7 días</option><option value="15">Próximos 15 días</option><option value="30">Próximos 30 días</option></select>
              <BotonExcel onClick={() => descargar('por-vencer')} />
            </div>
          </div>
          <p className="small text-muted mb-2">Recuérdales que renueven antes de que venza (aún no renovaron).</p>
          <div className="table-responsive"><table className="table table-hover align-middle mb-0">
            <thead className="table-active"><tr><th>Clienta</th><th>Membresía</th><th>Vence</th><th>Último aviso</th><th></th></tr></thead>
            <tbody id="rep_tabla_vencer">
              <Filas lista={vencer && vencer.datos} falla={vencer && vencer.falla} columnas={5} vacio="Ninguna membresía por vencer sin renovar">
                {(f) => (
                  <tr key={f.membresia_id}>
                    <Clienta f={f} />
                    <td>{f.tipo}</td>
                    <td><strong>{fecha(f.vence)}</strong><div className={`small fw-semibold ${f.dias_restantes <= 1 ? 'text-danger' : 'text-muted'}`}>{f.dias_restantes <= 0 ? 'vence hoy' : f.dias_restantes === 1 ? 'mañana' : 'en ' + f.dias_restantes + ' días'}</div></td>
                    <td className="small">{f.ultimo_aviso ? fechaAviso(f.ultimo_aviso) : <span className="text-muted">sin aviso</span>}</td>
                    <Contactar f={f} mensaje={`Hola ${primerNombre(f.nombre)}, te saludamos de GIRL FIT. Tu membresía vence el ${fecha(f.vence)}. ¿Te ayudamos a renovarla para que sigas entrenando?`}>
                      {f.correo ? <button type="button" className="btn btn-sm btn-outline-primary me-1" title="Enviar recordatorio por correo" disabled={enviando.includes(f.membresia_id)} onClick={() => recordar(f.membresia_id)}><i className="fas fa-envelope"></i> Recordar</button> : null}
                      <a className="btn btn-sm btn-gym" href={`/pagos?renovar=${f.cliente_id}`} onClick={(e) => { e.preventDefault(); ir(`/pagos?renovar=${f.cliente_id}`); }}><i className="fas fa-sync-alt"></i> Renovar</a>
                    </Contactar>
                  </tr>
                )}
              </Filas>
            </tbody>
          </table></div>
        </div>

        <div className="table-container mb-3">
          <div className="d-flex flex-wrap gap-2 justify-content-between align-items-center mb-1">
            <h6 className="fw-bold m-0"><i className="fas fa-user-minus me-2 text-danger"></i>No renovaron <span className="badge rounded-pill text-bg-danger">{cuantos(noRenovaron)}</span></h6>
            <div className="d-flex gap-2 align-items-center">
              <select className="form-select form-select-sm w-auto" id="rep_dias_no_renovaron" value={diasNoRenovaron} onChange={(e) => setDiasNoRenovaron(e.target.value)}><option value="30">Vencieron hace 30 días o menos</option><option value="60">Hace 60 días o menos</option><option value="90">Hace 90 días o menos</option></select>
              <BotonExcel onClick={() => descargar('no-renovaron')} />
            </div>
          </div>
          <p className="small text-muted mb-2">Su membresía venció y no volvieron: invítalas a regresar.</p>
          <div className="table-responsive"><table className="table table-hover align-middle mb-0">
            <thead className="table-active"><tr><th>Clienta</th><th>Última membresía</th><th>Venció</th><th>Asistencias</th><th></th></tr></thead>
            <tbody id="rep_tabla_no_renovaron">
              <Filas lista={noRenovaron && noRenovaron.datos} falla={noRenovaron && noRenovaron.falla} columnas={5} vacio="Nadie dejó vencer su membresía en ese periodo">
                {(f, i) => (
                  <tr key={i}>
                    <Clienta f={f} />
                    <td>{f.tipo || '-'}</td>
                    <td>{fecha(f.vencio)} <span className="badge bg-secondary">hace {f.dias} días</span></td>
                    <td>{f.asistencias}</td>
                    <Contactar f={f} mensaje={`Hola ${primerNombre(f.nombre)}, te extrañamos en GIRL FIT. ¿Te gustaría volver a entrenar con nosotras? Tenemos membresías para ti.`} />
                  </tr>
                )}
              </Filas>
            </tbody>
          </table></div>
        </div>

        <div className="table-container">
          <div className="d-flex flex-wrap gap-2 justify-content-between align-items-center mb-1">
            <h6 className="fw-bold m-0"><i className="fas fa-user-clock me-2 text-secondary"></i>Tienen membresía pero no vienen <span className="badge rounded-pill text-bg-secondary">{cuantos(inactivas)}</span></h6>
            <div className="d-flex gap-2 align-items-center">
              <select className="form-select form-select-sm w-auto" id="rep_dias_inactivas" value={diasInactivas} onChange={(e) => setDiasInactivas(e.target.value)}><option value="7">Hace 7+ días</option><option value="14">Hace 14+ días</option><option value="30">Hace 30+ días</option></select>
              <BotonExcel onClick={() => descargar('inactivas')} />
            </div>
          </div>
          <p className="small text-muted mb-2">Están pagando pero dejaron de venir: un mensaje a tiempo evita que no renueven.</p>
          <div className="table-responsive"><table className="table table-hover align-middle mb-0">
            <thead className="table-active"><tr><th>Clienta</th><th>Membresía vence</th><th>Última asistencia</th><th></th></tr></thead>
            <tbody id="rep_tabla_inactivas">
              <Filas lista={inactivas && inactivas.datos} falla={inactivas && inactivas.falla} columnas={4} vacio="Todas las clientas con membresía vienen con regularidad">
                {(f, i) => (
                  <tr key={i}>
                    <Clienta f={f} />
                    <td>{fecha(f.vence)}</td>
                    <td>{f.ultima_asistencia ? <>{fecha(f.ultima_asistencia)} <span className="badge bg-warning text-dark">hace {f.dias_sin_venir} días</span></> : <span className="badge bg-danger">Nunca vino</span>}</td>
                    <Contactar f={f} mensaje={`Hola ${primerNombre(f.nombre)}, te saludamos de GIRL FIT. Hace unos días que no te vemos, ¿todo bien? Te esperamos para seguir con tu rutina.`} />
                  </tr>
                )}
              </Filas>
            </tbody>
          </table></div>
        </div>
      </div>
    </Pagina>
  );
}
