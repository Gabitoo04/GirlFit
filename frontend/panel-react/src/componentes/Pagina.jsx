// Esqueleto de cada módulo en React.
//   Fila 1: ☰, título, campana y avatar (siempre en el mismo lugar en todos los módulos).
//   Fila 2 (si hay): una ayuda corta de una línea a la izquierda y los botones del módulo a la derecha
//   (el botón principal va al final, con la clase btn-gym).
//   <Pagina titulo="Sedes" icono="fa-map-marker-alt" ayuda="Las sedes activas se ven en la web."
//           acciones={<button className="btn btn-gym">Nueva sede</button>}> ... </Pagina>
import { alternarMenu } from '../nucleo/menuLateral';
import Campana from './Campana.jsx';
import MenuUsuario from './MenuUsuario.jsx';
import { useGrupoActual, usePantallaActual } from '../nucleo/pantallaActual';
import { seccionDe } from '../nucleo/modulos';
import { puede } from '../nucleo/sesion';

// Pestañas de una sección (varios módulos juntos, nucleo/modulos.js -> SECCIONES): solo las que la usuaria puede abrir.
// Con una sola permitida no se muestran.
function PestanasSeccion({ sesion, ir }) {
  const actual = usePantallaActual();
  const sec = seccionDe(actual);
  const pestanas = sec && sesion ? sec.pestanas.filter(([p]) => puede(sesion, p)) : [];
  if (pestanas.length < 2 || sec.sinPestanas) return null;
  return (
    <div className="gf-pestanas-seccion mb-3" role="tablist" aria-label={sec.texto}>
      {pestanas.map(([p, texto]) => (
        <button key={p} type="button" role="tab" data-pestana={p} aria-selected={p === actual} className={p === actual ? 'activo' : ''}
          onClick={() => p !== actual && ir('/' + p)}>{texto}</button>
      ))}
    </div>
  );
}

// Diseño del prototipo de Claude Design: cabecera fija arriba (grupo del menú en rosa + título grande) y el cuerpo
// del módulo debajo, con márgenes amplios (estilos/tema.css).
export default function Pagina({ titulo, icono, ayuda, acciones, sesion, ir, children }) {
  const grupo = useGrupoActual();
  return (
    <div className="content w-100">
      <div className="gf-cabecera d-flex justify-content-between align-items-center gap-2">
        <div className="d-flex align-items-center gap-3" style={{ minWidth: 0 }}>
          <button type="button" className="btn btn-outline-secondary border-0" id="btn-toggle-sidebar" onClick={alternarMenu}
            style={{ fontSize: '1.2rem', padding: '0.375rem 0.75rem' }} aria-label="Mostrar u ocultar el menú">
            <i className="fas fa-bars"></i>
          </button>
          <div style={{ minWidth: 0 }}>
            <span className="gf-migas">{grupo}</span>
            <h2 className="text-dark fw-bold m-0 text-truncate">{icono ? <i className={`fas ${icono} me-2`}></i> : null}{titulo}</h2>
          </div>
        </div>
        <div className="d-flex align-items-center gap-3 flex-shrink-0">
          <Campana ir={ir} />
          <MenuUsuario sesion={sesion} />
        </div>
      </div>
      <div className="gf-cuerpo">
      <PestanasSeccion sesion={sesion} ir={ir} />
      {ayuda || acciones ? (
        <div className="pagina-acciones d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          {ayuda ? <p className="text-muted mb-0 small">{ayuda}</p> : <span></span>}
          {acciones ? <div className="d-flex flex-wrap align-items-center gap-2 ms-auto">{acciones}</div> : null}
        </div>
      ) : null}
      {children}
      </div>
    </div>
  );
}
