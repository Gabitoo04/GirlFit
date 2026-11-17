// Zona del módulo (a la derecha del menú): el módulo de la ruta actual (nucleo/modulos.js -> REACT), que se
// carga la primera vez que se abre (o antes, con la precarga en segundo plano).
import { Suspense, useEffect } from 'react';
import { REACT, pantallaDe, precargarModulos } from '../nucleo/modulos';
import { PantallaActual } from '../nucleo/pantallaActual';

// Mientras se descarga el módulo: la barra fina arriba y, si tarda más de 200 ms, el esqueleto de una página
// (título, buscador y filas) para que se note que algo viene
function Cargando() {
  return (
    <>
      <div className="panel-cargando" role="progressbar" aria-label="Cargando módulo"></div>
      <div className="gf-esqueleto-modulo gf-esqueleto-aparece" aria-hidden="true">
        <span className="gf-hueso mb-3" style={{ width: 260, height: 28 }}></span>
        <span className="gf-hueso mb-4" style={{ width: 380, height: 14 }}></span>
        <span className="gf-hueso mb-4" style={{ width: '100%', maxWidth: 420, height: 40, borderRadius: 12 }}></span>
        {[0, 1, 2, 3, 4, 5].map(i => <span key={i} className="gf-hueso mb-3" style={{ width: '100%', height: 46, borderRadius: 12 }}></span>)}
      </div>
    </>
  );
}

export default function Contenido({ ruta, sesion, ir }) {
  const Modulo = REACT[pantallaDe(ruta)];
  // Primero el módulo abierto; cuando el navegador está libre, el resto
  useEffect(() => {
    const libre = window.requestIdleCallback || ((fn) => setTimeout(fn, 1500));
    libre(precargarModulos, { timeout: 3000 });
  }, []);
  return (
    <main className="panel-area">
      {Modulo ? (
        <div className="panel-modulo">
          <PantallaActual.Provider value={pantallaDe(ruta)}>
            <Suspense fallback={<Cargando />}><Modulo sesion={sesion} ir={ir} ruta={ruta} /></Suspense>
          </PantallaActual.Provider>
        </div>
      ) : <Cargando />}
    </main>
  );
}
