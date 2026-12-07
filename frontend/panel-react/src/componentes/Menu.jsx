// Menú lateral: siempre visible y nunca se vuelve a dibujar al cambiar de módulo. Mismo HTML y clases que el
// menú antiguo (frontend/panel/js/menu.js), así se ve igual con los estilos de style-dashboard.css.
// Grupos siempre abiertos, como el prototipo: un título en rosa y debajo sus módulos (sin acordeón).
import { useEffect, useRef } from 'react';
import { GRUPOS, MODULOS, seccionDe } from '../nucleo/modulos';
import { puede } from '../nucleo/sesion';
import { cambiarModoMenu, modoMenu } from '../nucleo/menuLateral';
import { useAvisosModulos } from '../nucleo/avisosModulos';

import { marca } from '../nucleo/marca';
// Circulito con los avisos sin leer de ese módulo (pedido web, renovación, reclamo...): se va al entrar al módulo
const Circulito = ({ n }) => (n > 0 ? <span className="gf-menu-aviso" aria-label={`${n} aviso${n === 1 ? '' : 's'} nuevo${n === 1 ? '' : 's'}`}>{n > 9 ? '9+' : n}</span> : null);

// Enlace sin dirección visible (la barra de estado no muestra la ruta). Ctrl+clic o clic central: nueva pestaña.
function Enlace({ ruta, activo, ir, className = '', children }) {
  const abrir = (e, nueva) => {
    e.preventDefault();
    if (nueva) window.open('/' + ruta, '_blank', 'noopener');
    else ir('/' + ruta);
  };
  return (
    <a role="link" tabIndex={0} className={`${className}${activo ? ' active' : ''}`}
      onClick={(e) => abrir(e, e.ctrlKey || e.metaKey || e.shiftKey)}
      onAuxClick={(e) => { if (e.button === 1) abrir(e, true); }}
      onKeyDown={(e) => { if (e.key === 'Enter') abrir(e, false); }}>
      {children}
    </a>
  );
}

export default function Menu({ sesion, actual, ir, abrirBuscador }) {
  const grupoActual = MODULOS[actual] && MODULOS[actual].grupo;
  const avisos = useAvisosModulos();
  const caja = useRef(null);

  // Mantener la posición del menú (también al volver a abrir el panel)
  useEffect(() => {
    const el = caja.current;
    const guardado = sessionStorage.getItem('sidebarScrollTop');
    if (guardado) el.scrollTop = parseInt(guardado, 10);
    const alMover = () => sessionStorage.setItem('sidebarScrollTop', el.scrollTop);
    el.addEventListener('scroll', alMover, { passive: true });
    return () => el.removeEventListener('scroll', alMover);
  }, []);

  return (
    <nav className="sidebar" ref={caja} aria-label="Menú principal">
      <Enlace ruta="dashboard" ir={ir} className="logo-link">
        <img src="/img/logo.png" alt={`Logo ${marca()}`} className="logo-sidebar" />
      </Enlace>
      <a href="/paginaweb/pages/index.html" target="_blank" rel="noopener" className="ver-web fw-bold mb-2">
        <i className="fas fa-arrow-up-right-from-square me-2"></i> Ver Web
      </a>
      <button type="button" className="gf-buscar-menu" onClick={abrirBuscador} title="Buscar un módulo o una acción (Ctrl+K)">
        <i className="fas fa-search"></i><span>Buscar</span><kbd>Ctrl K</kbd>
      </button>

      {GRUPOS.map(([titulo, iconoGrupo, todos]) => {
        const modulos = todos.filter(([ruta]) => puede(sesion, ruta));
        if (!modulos.length) return null;
        // Los módulos de una sección (SECCIONES) van en una sola entrada, que abre la primera pestaña permitida
        const vistas = new Set();
        const enlaces = modulos.map(([ruta, icono, texto]) => {
          const sec = seccionDe(ruta);
          if (sec) {
            if (vistas.has(sec)) return null;
            vistas.add(sec);
            const primera = sec.pestanas.map(([p]) => p).find(p => puede(sesion, p)) || ruta;
            return (
              <Enlace key={ruta} ruta={primera} ir={ir} activo={!!seccionDe(actual) && seccionDe(actual) === sec}>
                <i className={`fas ${sec.icono} me-2`}></i> {sec.texto}
                <Circulito n={sec.pestanas.reduce((t, [p]) => t + (puede(sesion, p) ? avisos[p] || 0 : 0), 0)} />
              </Enlace>
            );
          }
          return (
            <Enlace key={ruta} ruta={ruta} ir={ir} activo={ruta === actual}>
              <i className={`fas ${icono} me-2`}></i> {texto}
              <Circulito n={avisos[ruta] || 0} />
            </Enlace>
          );
        });
        if (!titulo) return enlaces;
        const enEste = titulo === grupoActual;
        return (
          <div key={titulo} className={`menu-grupo abierto fijo${enEste ? ' actual' : ''}`} data-grupo={titulo} role="group" aria-label={titulo}>
            <div className="menu-grupo-titulo text-uppercase"><i className={`fas ${iconoGrupo}`}></i><span>{titulo}</span></div>
            <div className="menu-grupo-items"><div>{enlaces}</div></div>
          </div>
        );
      })}

      {/* Modo del menú (escritorio): un solo botón que alterna entre completo y solo íconos. El texto lo elige el
          CSS según la clase de <html> (el ☰ de cada módulo también cambia el modo) */}
      <div className="menu-modos">
        <button type="button" className="menu-alternar" onClick={() => cambiarModoMenu(modoMenu() === 'iconos' ? 'fijo' : 'iconos')}>
          <span className="menu-contraer" title="Dejar solo los íconos para tener más espacio"><i className="fas fa-angles-left me-2"></i>Contraer menú</span>
          <span className="menu-expandir" title="Expandir menú"><i className="fas fa-angles-right"></i><span className="visually-hidden">Expandir menú</span></span>
        </button>
      </div>
    </nav>
  );
}
