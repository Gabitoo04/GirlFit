// =============================================
// GIRL FIT - Reportes
// =============================================
// Pensado para leerse de un vistazo:
//   - Período en un toque (Hoy, 7 días, 30 días, Este mes, Mes pasado o Personalizado); se aplica solo.
//   - Cada indicador se compara con el período anterior del mismo largo (▲ / ▼).
//   - Diseño del prototipo: todo en una página. Filtros arriba, 4 indicadores, ingresos y su desglose (concepto o
//     método), horas con más gente, clientas para contactar (por vencer, no renovaron y no vienen) con WhatsApp,
//     correo y Renovar, asistencias por día y retención.
// Mismas rutas de la API y exportación a Excel (CSV) que antes.
import { useCallback, useEffect, useRef, useState } from 'react';
import Pagina from '../componentes/Pagina.jsx';
import { api, fecha, soles } from '../nucleo/api';
import { error, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { hoyTexto } from '../nucleo/util';
import './Reportes.css';
import { nombrePropio } from '../componentes/Ui.jsx';
import { ControlesPagina, usePaginaLocal } from '../componentes/Paginado.jsx';
import { rangoFecha } from '../nucleo/fechas';

import { marca } from '../nucleo/marca';
const ROSA = '#AD5577', ROSA_SUAVE = 'rgba(173, 85, 119, 0.15)', GRIS = '#B9B0A6', BORDE = '#E6DDD3';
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

// Píldora "▲ 12% vs. período anterior" (verde si mejora, rojo si empeora; "malo" invierte los colores)
function Comparacion({ actual, previo, malo = false }) {
  if (previo === null || previo === undefined) return null;
  if (!previo) return actual ? <span className="rep-delta neutro">nuevo frente al período anterior</span> : <span className="rep-delta neutro">sin cambios</span>;
  const cambio = Math.round(((actual - previo) / previo) * 100);
  if (cambio === 0) return <span className="rep-delta neutro">igual que el período anterior</span>;
  const sube = cambio > 0;
  const bueno = malo ? !sube : sube;
  return <span className={`rep-delta ${bueno ? 'bien' : 'mal'}`}><i className={`fas fa-arrow-trend-${sube ? 'up' : 'down'}`}></i>{Math.abs(cambio)}% vs. período anterior</span>;
}

function Indicador({ titulo, valor, detalle, comparacion }) {
  return (
    <div className="rep-card rep-kpi">
      <span className="rep-kpi-titulo">{titulo}</span>
      <b className="rep-kpi-valor">{valor}</b>
      {comparacion}
      {detalle ? <span className="rep-kpi-detalle">{detalle}</span> : null}
    </div>
  );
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
const BotonExcel = ({ onClick, texto = 'Excel' }) => <button type="button" className="rep-excel" onClick={onClick} title="Descargar en Excel"><i className="fas fa-download"></i>{texto}</button>;

// Productos vendidos en el período: ranking por unidades, con lo vendido en el local y en la tienda web, de a 10
// Balance del negocio: cuánto deja cada parte (membresías, tienda en el local y tienda online) y cómo cambia en el tiempo
const COLOR_GRUPO = { 'Membresías': ROSA, 'Tienda en el local': '#F2A7C3', 'Tienda online': '#6E2C49', 'Otro': GRIS };
const AYUDA_GRUPO = { 'Membresías': 'inscripciones, renovaciones y cambios', 'Tienda en el local': 'ventas en recepción', 'Tienda online': 'web y app: recojo y delivery', 'Otro': 'otros cobros' };
function BalanceNegocio({ ing, agrupado }) {
  if (!ing) return null;
  const { grupos, porPeriodo } = ing.balance;
  const hay = grupos.some(g => g.total > 0);
  const tienda = grupos.filter(g => g.grupo.startsWith('Tienda')).reduce((t, g) => t + g.total, 0);
  const membresias = (grupos.find(g => g.grupo === 'Membresías') || { total: 0 }).total;
  const config = {
    type: 'bar',
    data: {
      labels: porPeriodo.map(p => agrupado === 'mes' ? nombreMes(p.periodo) : fecha(p.periodo).slice(0, 5)),
      datasets: grupos.map(g => ({ label: g.grupo, data: porPeriodo.map(p => p[g.grupo] || 0), backgroundColor: COLOR_GRUPO[g.grupo], borderRadius: 3, maxBarThickness: 38, stack: 'total' }))
    },
    options: {
      maintainAspectRatio: false,
      plugins: { tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${soles(c.raw)}` } } },
      scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, beginAtZero: true, grid: { color: BORDE }, border: { display: false } } }
    }
  };
  return (
    <div className="rep-tarjeta" id="rep_balance">
      <span className="rep-titulo">Membresías y tienda</span>
      <span className="rep-ayuda">Cuánto dejó cada parte del negocio en el período (los pagos anulados no cuentan).</span>
      {!hay ? <div className="rep-vacio"><i className="fas fa-scale-balanced"></i>Sin ingresos en el período</div> : (
        <>
          <div className="rep-minis" id="rep_balance_grupos">
            {grupos.map(g => (
              <div key={g.grupo} className="rep-mini" style={{ borderLeft: `5px solid ${COLOR_GRUPO[g.grupo]}` }}>
                <span>{g.grupo}</span><b>{soles(g.total)}</b><small>{g.porcentaje}% · {g.cantidad} pago(s) · {AYUDA_GRUPO[g.grupo]}</small>
              </div>
            ))}
          </div>
          <div className="rep-proporcion" aria-hidden="true">
            {grupos.filter(g => g.total > 0).map(g => <div key={g.grupo} title={`${g.grupo}: ${g.porcentaje}%`} style={{ width: `${g.porcentaje}%`, background: COLOR_GRUPO[g.grupo] }}></div>)}
          </div>
          <span className="small fw-bold" id="rep_balance_frase">
            {tienda && membresias ? (membresias >= tienda
              ? <>Las membresías dejaron {soles(membresias - tienda)} más que la tienda (local + online).</>
              : <>La tienda (local + online) dejó {soles(tienda - membresias)} más que las membresías.</>)
              : tienda ? 'En el período solo hubo ingresos de la tienda.' : 'En el período solo hubo ingresos de membresías.'}
          </span>
          <GraficoRep id="grafico_balance" config={config} alto={220} />
        </>
      )}
    </div>
  );
}

function ProductosVendidos({ datos, alDescargar }) {
  const pagina = usePaginaLocal(datos && datos.filas);
  const r = datos && datos.resumen;
  const tope = datos && datos.filas && datos.filas.length ? datos.filas[0].unidades : 1;
  return (
    <div className="rep-tarjeta" id="rep_productos">
      <div className="d-flex align-items-center gap-2">
        <span className="rep-titulo flex-grow-1">Productos vendidos</span>
        <BotonExcel onClick={alDescargar} />
      </div>
      <span className="rep-ayuda">Unidades de cada producto en el período, de la más vendida a la menos. "Local" = vendido en recepción; "Web" = pedidos de la página web o la app (recojo o delivery). Los pagos anulados no cuentan.</span>
      {datos && datos.falla ? <div className="text-danger small py-2">{datos.falla}</div>
        : !datos ? [0, 1, 2].map(i => <span key={i} className="gf-hueso" style={{ height: 44, borderRadius: 12 }}></span>)
          : !datos.filas.length ? <div className="rep-vacio"><i className="fas fa-box-open"></i>No se vendieron productos en el período</div>
            : (
              <>
                <div className="rep-minis" id="rep_productos_resumen">
                  <div className="rep-mini"><span>Unidades</span><b>{r.unidades}</b><small>{r.productos} producto(s)</small></div>
                  <div className="rep-mini"><span>Vendido</span><b>{soles(r.monto)}</b></div>
                  <div className="rep-mini"><span>En el local</span><b>{r.unidades_local}</b><small>{soles(r.monto_local)}</small></div>
                  <div className="rep-mini"><span>Tienda web</span><b>{r.unidades_web}</b><small>{soles(r.monto_web)}</small></div>
                </div>
                <div className="table-responsive">
                  <table className="table table-sm align-middle mb-0">
                    <thead><tr><th>#</th><th>Producto</th><th className="text-end">Unidades</th><th className="text-end">Local</th><th className="text-end">Web</th><th className="text-end">Vendido</th></tr></thead>
                    <tbody id="rep_productos_filas">
                      {pagina.filas.map((f, i) => (
                        <tr key={f.id}>
                          <td className="text-muted">{(pagina.datos.pagina - 1) * pagina.datos.por_pagina + i + 1}</td>
                          <td style={{ minWidth: 200 }}>
                            <div className="fw-semibold">{f.nombre}</div>
                            <div className="rep-barra" style={{ height: 6, borderRadius: 4, background: '#F6E3EC', marginTop: 4 }}><div style={{ width: `${Math.max(4, Math.round(f.unidades / tope * 100))}%`, height: '100%', borderRadius: 4, background: ROSA }}></div></div>
                          </td>
                          <td className="text-end fw-bold">{f.unidades}</td>
                          <td className="text-end">{f.unidades_local}</td>
                          <td className="text-end">{f.unidades_web}</td>
                          <td className="text-end">{soles(f.monto)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {pagina.datos.paginas > 1 ? <ControlesPagina lista={pagina} /> : null}
              </>
            )}
    </div>
  );
}

// Lista de clientas por contactar, de a 10 por página
function ListaContactos({ lista, falla, vacio, children }) {
  const pagina = usePaginaLocal(lista);
  if (falla) return <div className="text-danger small py-2">{falla}</div>;
  if (!lista) return [0, 1, 2].map(i => <span key={i} className="gf-hueso" style={{ height: 52, borderRadius: 12 }}></span>);
  if (!lista.length) return <div className="rep-vacio"><i className="fas fa-check-circle"></i>{vacio}</div>;
  return (
    <>
      {pagina.filas.map(children)}
      {pagina.datos.paginas > 1 ? <ControlesPagina lista={pagina} /> : null}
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

// Una clienta de la lista: nombre, detalle y los botones para contactarla
function Contacto({ f, detalle, mensaje, children }) {
  const wa = enlaceWhatsApp(f.telefono, mensaje);
  return (
    <div className="rep-contacto">
      <div className="flex-grow-1" style={{ minWidth: 0 }}>
        <span className="rep-contacto-nombre">{nombrePropio(f.nombre)}</span>
        <span className="rep-contacto-detalle">{detalle}</span>
        <span className="rep-contacto-detalle">{f.telefono || 'sin celular'}{f.correo ? ` · ${f.correo}` : ''}</span>
      </div>
      <div className="d-flex flex-wrap justify-content-end gap-1">
        {wa ? <a className="rep-boton wa" href={wa} target="_blank" rel="noopener noreferrer" title="Escribir por WhatsApp con el mensaje listo"><i className="fab fa-whatsapp"></i>WhatsApp</a> : null}
        {children}
      </div>
    </div>
  );
}

export default function Reportes({ sesion, ir, ruta }) {
  const [desglose, setDesglose] = useState('tipo'); // tipo (concepto) | metodo
  const [lista, setLista] = useState('vencer'); // vencer | norenovaron | inactivas
  const [periodo, setPeriodo] = useState('30');
  const [rango, setRango] = useState(() => rangoDe('30'));
  const [agrupar, setAgrupar] = useState('dia');
  const [diasVencer, setDiasVencer] = useState('7');
  const [diasInactivas, setDiasInactivas] = useState('14');
  const [mesesRetencion, setMesesRetencion] = useState('6');
  const [diasNoRenovaron, setDiasNoRenovaron] = useState('60');

  const [productos, setProductos] = useState(null); // { desde, hasta, filas, resumen } o { falla }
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

  const cargarProductos = useCallback(async (desde, hasta) => {
    try { setProductos(await api(`/api/reportes/productos?desde=${desde}&hasta=${hasta}`)); } catch (e) { setProductos({ falla: e.message || 'Error cargando el reporte' }); }
  }, []);

  // Todo se aplica solo al cambiar (sin botón Actualizar)
  useEffect(() => { cargarProductos(rango.desde, rango.hasta); }, [rango, cargarProductos]);
  useEffect(() => { cargarIngresos(rango.desde, rango.hasta, agrupar); }, [rango, agrupar, cargarIngresos]);
  useEffect(() => { cargarVencer(diasVencer); }, [diasVencer, cargarVencer]);
  useEffect(() => { cargarInactivas(diasInactivas); }, [diasInactivas, cargarInactivas]);
  // Desde un aviso de la campana ("/reportes?lista=inactivas"): abre esa lista y la muestra
  useEffect(() => {
    const pedida = new URLSearchParams(String(ruta || '').split('?')[1] || '').get('lista');
    if (!['vencer', 'norenovaron', 'inactivas'].includes(pedida)) return;
    setLista(pedida);
    if (pedida === 'inactivas') setDiasInactivas('14');
    // Espera a que carguen los gráficos de arriba (cambian el alto) antes de bajar hasta la lista
    const t = setTimeout(() => { const el = document.getElementById('rep_contactar'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 900);
    return () => clearTimeout(t);
  }, [ruta]);
  useEffect(() => { cargarRetencion(mesesRetencion); }, [mesesRetencion, cargarRetencion]);
  useEffect(() => { cargarNoRenovaron(diasNoRenovaron); }, [diasNoRenovaron, cargarNoRenovaron]);

  useTiempoReal(['cuentas', 'productos'], () => {
    const a = actual.current;
    cargarIngresos(a.desde, a.hasta, a.agrupar);
    cargarProductos(a.desde, a.hasta);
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
    kpis = (
      <>
        <Indicador titulo="Ingresos cobrados" valor={soles(ing.resumen.total)} detalle={`${ing.resumen.cantidad} pago(s)`}
          comparacion={<Comparacion actual={Number(ing.resumen.total)} previo={Number(previo.ing.resumen.total)} />} />
        <Indicador titulo="Gastos del local" valor={soles(ing.gastos ? ing.gastos.total : 0)}
          detalle={`quedan ${soles(Number(ing.resumen.total) - Number(ing.gastos ? ing.gastos.total : 0))} (ingresos − gastos)`}
          comparacion={<Comparacion actual={Number(ing.gastos ? ing.gastos.total : 0)} previo={Number(previo.ing.gastos ? previo.ing.gastos.total : 0)} malo />} />
        <Indicador titulo="Asistencias" valor={Number(asis.resumen.ingresos || 0)} detalle={`${asis.resumen.clientas || 0} clienta(s) distintas`}
          comparacion={<Comparacion actual={Number(asis.resumen.ingresos || 0)} previo={Number(previo.asis.resumen.ingresos || 0)} />} />
        <Indicador titulo="Ingresos denegados" valor={Number(asis.resumen.denegados || 0)} detalle="llegaron con la membresía vencida o congelada"
          comparacion={<Comparacion actual={Number(asis.resumen.denegados || 0)} previo={Number(previo.asis.resumen.denegados || 0)} malo />} />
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
          datasets: [{ label: 'Ingresos (S/)', data: ing.porPeriodo.map(p => Number(p.total)), backgroundColor: ROSA, borderRadius: 4, maxBarThickness: 38 }]
        },
        options: { maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => soles(c.raw) } } }, scales: { x: { grid: { display: false } }, y: { beginAtZero: true, grid: { color: BORDE }, border: { display: false } } } }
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
        data: { labels: horas.map(h => `${h}:00`), datasets: [{ label: 'Ingresos', data: horas.map(h => porHora[h] || 0), backgroundColor: horas.map(h => (h === pico && porHora[h] ? ROSA : BORDE)), borderRadius: 4 }] },
        options: { maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { grid: { display: false } }, y: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: BORDE }, border: { display: false } } } }
      }
    };
    const total = Number(ing.resumen.total) || 0;
    // Barras de proporción: la más grande ocupa todo el ancho; a la derecha el monto y el % del total
    const barras = (lista, clave, vacio) => {
      const mayor = Math.max(0, ...lista.map(r => Number(r.total)));
      return lista.length ? lista.map((r, i) => (
        <div key={i} className="rep-barra-fila">
          <div className="d-flex align-items-baseline gap-2">
            <span className="flex-grow-1 fw-bold small">{r[clave] || '-'} <span className="text-muted fw-normal">({r.cantidad})</span></span>
            <b className="small">{soles(r.total)}</b>
            <span className="rep-pct">{total ? Math.round(Number(r.total) * 100 / total) : 0}%</span>
          </div>
          <div className="rep-barra"><div style={{ width: `${mayor ? Number(r.total) * 100 / mayor : 0}%` }}></div></div>
        </div>
      )) : <p className="text-muted small mb-0">{vacio}</p>;
    };
    porMetodo = barras(ing.porMetodo, 'metodo', 'Sin ingresos en el período');
    porTipo = barras(ing.porTipo, 'tipo', 'Sin ingresos en el período');
  } else if (ingresos) {
    kpis = <div className="alert alert-danger mb-0" style={{ gridColumn: '1 / -1' }}>{ingresos.falla}</div>;
  }

  // ---------------- Clientas: retención ----------------
  let kpisRet = null, graficoRet = null;
  if (retencion && retencion.datos) {
    const d = retencion.datos;
    const r = d.resumen;
    kpisRet = (
      <>
        <div className="rep-mini"><span>Tasa de renovación</span><b>{r.tasa === null ? '-' : `${r.tasa}%`}</b><small>{r.renovaron} de {r.vencieron} renovaron</small></div>
        <div className="rep-mini"><span>No renovaron</span><b>{r.vencieron - r.renovaron}</b><small>en {d.meses} meses</small></div>
        <div className="rep-mini"><span>Clientas nuevas</span><b>{r.nuevas}</b><small>primera membresía</small></div>
        <div className="rep-mini"><span>Activas hoy</span><b>{r.activas}</b><small>con membresía vigente</small></div>
      </>
    );
    graficoRet = {
      type: 'bar',
      data: {
        labels: d.porMes.map(m => nombreMes(m.mes)),
        datasets: [
          { label: 'Renovaron', data: d.porMes.map(m => m.renovaron), backgroundColor: ROSA, borderRadius: 4, stack: 'vencieron' },
          { label: 'No renovaron', data: d.porMes.map(m => m.no_renovaron), backgroundColor: BORDE, borderRadius: 4, stack: 'vencieron' },
          { label: 'Nuevas', data: d.porMes.map(m => m.nuevas), backgroundColor: '#FF9EC4', borderRadius: 4, stack: 'nuevas' }
        ]
      },
      options: {
        maintainAspectRatio: false,
        scales: { x: { grid: { display: false } }, y: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: BORDE }, border: { display: false } } },
        plugins: { tooltip: { callbacks: { footer: (items) => { const m = d.porMes[items[0].dataIndex]; return m.tasa === null ? 'Sin vencimientos ese mes' : `Tasa de renovación: ${m.tasa}%`; } } } }
      }
    };
  } else if (retencion) {
    kpisRet = <div className="text-danger small" style={{ gridColumn: '1 / -1' }}>{retencion.falla}</div>;
  }

  const cuantos = (x) => (x && x.datos ? x.datos.length : null);
  const etiquetaPeriodo = { hoy: 'hoy', 7: 'en los últimos 7 días', 30: 'en los últimos 30 días', mes: 'este mes', mes_pasado: 'el mes pasado' }[periodo]
    || `del ${fecha(rango.desde)} al ${fecha(rango.hasta)}`;
  const LISTAS = {
    vencer: { texto: 'Por vencer', n: cuantos(vencer), ayuda: 'Su membresía está por vencer y aún no renovaron: recuérdales a tiempo.', reporte: 'por-vencer',
      filtro: <select className="form-select form-select-sm w-auto" id="rep_dias_vencer" aria-label="Días" value={diasVencer} onChange={(e) => setDiasVencer(e.target.value)}><option value="3">Próximos 3 días</option><option value="7">Próximos 7 días</option><option value="15">Próximos 15 días</option><option value="30">Próximos 30 días</option></select> },
    norenovaron: { texto: 'No renovaron', n: cuantos(noRenovaron), ayuda: 'Su membresía venció y no volvieron: invítalas a regresar.', reporte: 'no-renovaron',
      filtro: <select className="form-select form-select-sm w-auto" id="rep_dias_no_renovaron" aria-label="Días" value={diasNoRenovaron} onChange={(e) => setDiasNoRenovaron(e.target.value)}><option value="30">Vencieron hace 30 días o menos</option><option value="60">Hace 60 días o menos</option><option value="90">Hace 90 días o menos</option></select> },
    inactivas: { texto: 'No vienen', n: cuantos(inactivas), ayuda: 'Tienen membresía pero dejaron de venir: un mensaje a tiempo evita que no renueven.', reporte: 'inactivas',
      filtro: <select className="form-select form-select-sm w-auto" id="rep_dias_inactivas" aria-label="Días" value={diasInactivas} onChange={(e) => setDiasInactivas(e.target.value)}><option value="7">Hace 7+ días</option><option value="14">Hace 14+ días</option><option value="30">Hace 30+ días</option></select> }
  };
  const cuandoVence = (f) => (f.dias_restantes <= 0 ? 'vence hoy' : f.dias_restantes === 1 ? 'vence mañana' : `vence en ${f.dias_restantes} días`);

  return (
    <Pagina titulo="Reportes" icono="fa-chart-line" sesion={sesion} ir={ir}>
      <div className="rep">
        {/* ---------- Filtros ---------- */}
        <div className="d-flex flex-wrap align-items-center gap-2" id="formRango">
          <div className="rep-seg" role="group" aria-label="Período">
            {PERIODOS.map(([id, texto]) => (
              <button key={id} type="button" className={periodo === id ? 'activo' : ''} aria-pressed={periodo === id} onClick={() => elegirPeriodo(id)}>{texto}</button>
            ))}
          </div>
          {periodo === 'otro' ? (
            <div className="d-flex align-items-center gap-2">
              <input type="date" {...rangoFecha('filtro')} className="form-control form-control-sm" id="rep_desde" aria-label="Desde" value={rango.desde} max={rango.hasta} onChange={(e) => e.target.value && setRango(r => ({ ...r, desde: e.target.value }))} />
              <span className="text-muted small">a</span>
              <input type="date" {...rangoFecha('filtro')} className="form-control form-control-sm" id="rep_hasta" aria-label="Hasta" value={rango.hasta} min={rango.desde} max={hoyTexto()} onChange={(e) => e.target.value && setRango(r => ({ ...r, hasta: e.target.value }))} />
            </div>
          ) : <span className="small fw-bold text-muted">{fecha(rango.desde)}{rango.desde !== rango.hasta ? ` al ${fecha(rango.hasta)}` : ''}</span>}
          <span className="flex-grow-1"></span>
          <label className="small fw-bold text-muted mb-0" htmlFor="rep_agrupar">Ver por</label>
          <select className="form-select form-select-sm w-auto" id="rep_agrupar" value={agrupar} onChange={(e) => setAgrupar(e.target.value)}><option value="dia">día</option><option value="mes">mes</option></select>
          <button type="button" className="btn btn-gym fw-bold" onClick={() => descargar('ingresos')}><i className="fas fa-download me-2"></i>Excel</button>
        </div>

        {/* ---------- Indicadores ---------- */}
        <div className="rep-kpis" id="rep_kpis">{kpis || [0, 1, 2, 3].map(i => <span key={i} className="gf-hueso" style={{ height: 128, borderRadius: 20 }}></span>)}</div>

        <div className="rep-fila">
          {/* Ingresos en el tiempo */}
          <div className="rep-tarjeta">
            <div className="d-flex align-items-baseline flex-wrap gap-2">
              <span className="rep-titulo flex-grow-1">Ingresos cobrados {etiquetaPeriodo}</span>
              {ingresos && ingresos.ing ? <span className="small fw-bold text-muted">Total: {soles(ingresos.ing.resumen.total)}</span> : null}
            </div>
            <span className="rep-ayuda">Cuánto se cobró cada {agrupar === 'mes' ? 'mes' : 'día'} (los pagos anulados no cuentan).</span>
            {graficos ? <GraficoRep id="grafico_ingresos" config={graficos.ingresos} alto={240} /> : <div style={{ height: 240 }}></div>}
          </div>

          {/* Desglose */}
          <div className="rep-tarjeta">
            <div className="d-flex align-items-center gap-2">
              <span className="rep-titulo flex-grow-1">{desglose === 'tipo' ? '¿Por qué pagaron?' : '¿Cómo pagaron?'}</span>
              <div className="rep-seg chico" role="group" aria-label="Ver por">
                <button type="button" className={desglose === 'tipo' ? 'activo' : ''} onClick={() => setDesglose('tipo')}>Concepto</button>
                <button type="button" className={desglose === 'metodo' ? 'activo' : ''} onClick={() => setDesglose('metodo')}>Método</button>
              </div>
            </div>
            <div id="rep_por_tipo" hidden={desglose !== 'tipo'}>{porTipo}</div>
            <div id="rep_por_metodo" hidden={desglose !== 'metodo'}>{porMetodo}</div>
          </div>
        </div>

        <BalanceNegocio ing={ingresos && ingresos.ing} agrupado={ingresos && ingresos.agrupado} />

        <ProductosVendidos datos={productos} alDescargar={() => descargar('productos')} />

        <div className="rep-fila">
          {/* Horas pico */}
          <div className="rep-tarjeta">
            <span className="rep-titulo">Horas con más gente</span>
            <span className="rep-ayuda">Ingresos por hora en el período · útil para turnos y clases</span>
            {graficos ? <GraficoRep id="grafico_horas" config={graficos.horas} alto={180} /> : <div style={{ height: 180 }}></div>}
            <span className="small fw-bold d-flex align-items-center gap-2"><i className="fas fa-fire" style={{ color: ROSA }}></i>
              {horaPico ? <>La hora más concurrida es {horaPico}</> : 'Aún no hay ingresos en el período.'}</span>
          </div>

          {/* Clientas para contactar */}
          <div className="rep-tarjeta" id="rep_contactar">
            <span className="rep-titulo">Clientas para contactar</span>
            <div className="rep-seg chico align-self-start" role="tablist">
              {Object.entries(LISTAS).map(([id, l]) => (
                <button key={id} type="button" role="tab" aria-selected={lista === id} className={lista === id ? 'activo' : ''} onClick={() => setLista(id)}>
                  {l.texto}{l.n ? <span className="rep-n">{l.n}</span> : null}
                </button>
              ))}
            </div>
            <div className="d-flex flex-wrap align-items-center gap-2">
              <span className="rep-ayuda flex-grow-1">{LISTAS[lista].ayuda}</span>
              {LISTAS[lista].filtro}
              <BotonExcel onClick={() => descargar(LISTAS[lista].reporte)} />
            </div>
            <div id="rep_tabla_vencer" className="rep-contactos" hidden={lista !== 'vencer'}>
              <ListaContactos lista={vencer && vencer.datos} falla={vencer && vencer.falla} vacio="Ninguna membresía por vencer sin renovar">
                {(f) => (
                  <Contacto key={f.membresia_id} f={f} detalle={<>{f.tipo} · <b className={f.dias_restantes <= 1 ? 'text-danger' : ''}>{cuandoVence(f)}</b> ({fecha(f.vence)}){f.ultimo_aviso ? ` · último aviso ${fechaAviso(f.ultimo_aviso)}` : ''}</>}
                    mensaje={`Hola ${primerNombre(f.nombre)}, te saludamos de ${marca()}. Tu membresía vence el ${fecha(f.vence)}. ¿Te ayudamos a renovarla para que sigas entrenando?`}>
                    {f.correo ? <button type="button" className="rep-boton" title="Enviar recordatorio por correo" disabled={enviando.includes(f.membresia_id)} onClick={() => recordar(f.membresia_id)}><i className="fas fa-envelope"></i>Recordar</button> : null}
                    <a className="rep-boton rosa" href={`/pagos?renovar=${f.cliente_id}`} onClick={(e) => { e.preventDefault(); ir(`/pagos?renovar=${f.cliente_id}`); }}><i className="fas fa-sync-alt"></i>Renovar</a>
                  </Contacto>
                )}
              </ListaContactos>
            </div>
            <div id="rep_tabla_no_renovaron" className="rep-contactos" hidden={lista !== 'norenovaron'}>
              <ListaContactos lista={noRenovaron && noRenovaron.datos} falla={noRenovaron && noRenovaron.falla} vacio="Nadie dejó vencer su membresía en ese período">
                {(f, i) => (
                  <Contacto key={i} f={f} detalle={<>{f.tipo || 'Membresía'} · venció el {fecha(f.vencio)} (hace {f.dias} días) · {f.asistencias} asistencia(s)</>}
                    mensaje={`Hola ${primerNombre(f.nombre)}, te extrañamos en ${marca()}. ¿Te gustaría volver a entrenar con nosotras? Tenemos membresías para ti.`} />
                )}
              </ListaContactos>
            </div>
            <div id="rep_tabla_inactivas" className="rep-contactos" hidden={lista !== 'inactivas'}>
              <ListaContactos lista={inactivas && inactivas.datos} falla={inactivas && inactivas.falla} vacio="Todas las clientas con membresía vienen con regularidad">
                {(f, i) => (
                  <Contacto key={i} f={f} detalle={<>{f.ultima_asistencia ? `Última asistencia: hace ${f.dias_sin_venir} días (${fecha(f.ultima_asistencia)})` : <b className="text-danger">Nunca vino</b>} · vence el {fecha(f.vence)}</>}
                    mensaje={`Hola ${primerNombre(f.nombre)}, te saludamos de ${marca()}. Hace unos días que no te vemos, ¿todo bien? Te esperamos para seguir con tu rutina.`} />
                )}
              </ListaContactos>
            </div>
          </div>
        </div>

        <div className="rep-fila">
          {/* Asistencias */}
          <div className="rep-tarjeta">
            <div className="d-flex align-items-center gap-2">
              <span className="rep-titulo flex-grow-1">Asistencias por día</span>
              <BotonExcel onClick={() => descargar('asistencias')} />
            </div>
            <span className="rep-ayuda">Ingresos al gimnasio. "Denegados": llegaron con la membresía vencida o congelada.</span>
            {graficos ? <GraficoRep id="grafico_asistencias" config={graficos.asistencias} alto={220} /> : <div style={{ height: 220 }}></div>}
          </div>

          {/* Retención */}
          <div className="rep-tarjeta">
            <div className="d-flex flex-wrap align-items-center gap-2">
              <span className="rep-titulo flex-grow-1">¿Las clientas renuevan?</span>
              <select className="form-select form-select-sm w-auto" id="rep_meses_retencion" aria-label="Meses" value={mesesRetencion} onChange={(e) => setMesesRetencion(e.target.value)}><option value="3">Últimos 3 meses</option><option value="6">Últimos 6 meses</option><option value="12">Últimos 12 meses</option></select>
              <BotonExcel onClick={() => descargar('retencion')} />
            </div>
            <span className="rep-ayuda">Cuenta como <b>renovó</b> si sacó una nueva membresía hasta 15 días después de que venciera la anterior.</span>
            <div className="rep-minis" id="rep_kpis_retencion">{kpisRet}</div>
            {graficoRet ? <GraficoRep id="grafico_retencion" config={graficoRet} alto={200} /> : <div style={{ height: 200 }}></div>}
          </div>
        </div>
      </div>
    </Pagina>
  );
}
