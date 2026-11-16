// Menú lateral: siempre visible y nunca se vuelve a dibujar al cambiar de módulo. Mismo HTML y clases que el
// menú antiguo (frontend/panel/js/menu.js), así se ve igual con los estilos de style-dashboard.css.
// Grupos en acordeón: se abre el de la pantalla actual (o el último que abrió la usuaria).
import { useEffect, useRef, useState } from 'react';
import { GRUPOS, MODULOS } from '../nucleo/modulos';
import { puede } from '../nucleo/sesion';
import { cambiarModoMenu } from '../nucleo/menuLateral';

const leerGrupo = () => { try { return localStorage.getItem('girlfit_menu_grupo'); } catch (e) { return null; } };
const guardarGrupo = (g) => { try { localStorage.setItem('girlfit_menu_grupo', g || ''); } catch (e) { /* sin almacenamiento */ } };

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
  const [abierto, setAbierto] = useState(() => grupoActual || leerGrupo());
  const caja = useRef(null);

  // Al ir a un módulo de otro grupo, se abre ese grupo
  useEffect(() => { if (grupoActual) setAbierto(grupoActual); }, [grupoActual]);

  // Mantener la posición del menú (también al volver a abrir el panel)
  useEffect(() => {
    const el = caja.current;
    const guardado = sessionStorage.getItem('sidebarScrollTop');
    if (guardado) el.scrollTop = parseInt(guardado, 10);
    const alMover = () => sessionStorage.setItem('sidebarScrollTop', el.scrollTop);
    el.addEventListener('scroll', alMover, { passive: true });
    return () => el.removeEventListener('scroll', alMover);
  }, []);

  const alternar = (titulo) => {
    const nuevo = abierto === titulo ? null : titulo;
    setAbierto(nuevo);
    guardarGrupo(nuevo);
  };

  return (
    <nav className="sidebar" ref={caja} aria-label="Menú principal">
      <Enlace ruta="dashboard" ir={ir} className="logo-link">
        <img src="/img/logo.png" alt="Logo GIRL FIT" className="logo-sidebar" />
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
        const enlaces = modulos.map(([ruta, icono, texto]) => (
          <Enlace key={ruta} ruta={ruta} ir={ir} activo={ruta === actual}>
            <i className={`fas ${icono} me-2`}></i> {texto}
          </Enlace>
        ));
        if (!titulo) return enlaces;
        const abrir = titulo === abierto;
        const enEste = titulo === grupoActual;
        return (
          <div key={titulo} className={`menu-grupo${abrir ? ' abierto' : ''}${enEste ? ' actual' : ''}`} data-grupo={titulo}
            title={enEste ? 'Estás en esta sección' : undefined}>
            <button type="button" className="menu-grupo-titulo text-uppercase" aria-expanded={abrir} onClick={() => alternar(titulo)}>
              <i className={`fas ${iconoGrupo}`}></i><span>{titulo}</span><i className="fas fa-chevron-down menu-grupo-flecha"></i>
            </button>
            <div className="menu-grupo-items"><div>{enlaces}</div></div>
          </div>
        );
      })}

      {/* Modo del menú (escritorio): fijo, solo íconos u oculto */}
      <div className="menu-modos" role="group" aria-label="Modo del menú">
        <button type="button" data-modo="fijo" onClick={() => cambiarModoMenu('fijo')} title="Menú fijo"><i className="fas fa-thumbtack"></i></button>
        <button type="button" data-modo="iconos" onClick={() => cambiarModoMenu('iconos')} title="Solo íconos"><i className="fas fa-bars"></i></button>
        <button type="button" data-modo="oculto" onClick={() => cambiarModoMenu('oculto')} title="Ocultar (aparece al acercar el mouse a la izquierda)"><i className="fas fa-eye-slash"></i></button>
      </div>
    </nav>
  );
}
