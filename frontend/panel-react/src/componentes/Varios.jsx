// Piezas pequeñas que repiten varios módulos.
import { useEffect, useRef } from 'react';
import { Campo } from './Campos.jsx';

// Tarjeta de indicador (Caja, Reportes): <div className="row g-3"><Kpi titulo=... /></div>
// oscura: la tarjeta destacada (fondo #2E2E2E, como "Ingresos hoy" del Dashboard)
export function Kpi({ titulo, valor, detalle, icono, color = '#f192b9', columnas = 'col-md-3', oscura = false }) {
  return (
    <div className={columnas}>
      <div className={`card rep-card p-3 h-100${oscura ? ' kpi-oscura' : ''}`}>
        <div className="d-flex justify-content-between">
          <span className="text-muted small fw-bold text-uppercase">{titulo}</span>
          <i className={`fas ${icono} fa-lg`} style={{ color }}></i>
        </div>
        <div className="valor">{valor}</div>
        <div className="small text-muted">{detalle}</div>
      </div>
    </div>
  );
}

// Nombres y apellidos en dos campos (como en todos los formularios del sistema). El servidor recibe
// "nombres" y "apellidos" y, donde hace falta, el nombre completo con unirNombre() (nucleo/util.js).
export function CamposNombre({ nombres, apellidos, alCambiarNombres, alCambiarApellidos, obligatorio = true, readOnly = false }) {
  return (
    <div className="row g-2">
      <div className="col-sm-6"><Campo etiqueta="Nombres" valor={nombres} alCambiar={alCambiarNombres} validar="parteNombre" obligatorio={obligatorio} readOnly={readOnly} clase="mb-2" /></div>
      <div className="col-sm-6"><Campo etiqueta="Apellidos" valor={apellidos} alCambiar={alCambiarApellidos} validar="parteNombre" obligatorio={obligatorio} readOnly={readOnly} clase="mb-2" /></div>
    </div>
  );
}

// Gráfico de Chart.js: <Grafico config={{ type: 'bar', data, options }} alto={260} />
// Chart.js se carga solo en los módulos que tienen gráficos.
export function Grafico({ config, alto = 260 }) {
  const lienzo = useRef(null);
  const texto = JSON.stringify(config);
  useEffect(() => {
    let grafico = null;
    let vivo = true;
    import('chart.js/auto').then(({ default: Chart }) => {
      if (vivo) grafico = new Chart(lienzo.current, JSON.parse(texto));
    });
    return () => { vivo = false; if (grafico) grafico.destroy(); };
  }, [texto]);
  return <div style={{ position: 'relative', height: alto }}><canvas ref={lienzo}></canvas></div>;
}
