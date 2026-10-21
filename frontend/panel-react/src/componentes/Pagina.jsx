// Esqueleto de cada módulo en React: la misma fila de título que el panel antiguo (☰, título, botones del
// módulo, campana y avatar) y el contenido debajo.
//   <Pagina titulo="Sedes" icono="fa-map-marker-alt" acciones={<button ...>Nueva sede</button>}> ... </Pagina>
import { alternarMenu } from '../nucleo/menuLateral';
import Campana from './Campana.jsx';
import MenuUsuario from './MenuUsuario.jsx';

export default function Pagina({ titulo, icono, acciones, sesion, ir, children }) {
  return (
    <div className="content p-4 w-100">
      <div className="d-flex justify-content-between align-items-center mb-4 flex-wrap gap-2">
        <div className="d-flex align-items-center gap-3">
          <button type="button" className="btn btn-outline-secondary border-0" id="btn-toggle-sidebar" onClick={alternarMenu}
            style={{ fontSize: '1.2rem', padding: '0.375rem 0.75rem' }} aria-label="Mostrar u ocultar el menú">
            <i className="fas fa-bars"></i>
          </button>
          <h2 className="text-dark fw-bold m-0">{icono ? <i className={`fas ${icono} me-2`}></i> : null}{titulo}</h2>
        </div>
        <div className="d-flex align-items-center gap-4">
          {acciones}
          <Campana ir={ir} />
          <MenuUsuario sesion={sesion} />
        </div>
      </div>
      {children}
    </div>
  );
}
