// Zona del módulo (a la derecha del menú): el módulo de la ruta actual (nucleo/modulos.js -> REACT), que se
// carga solo la primera vez que se abre.
import { Suspense } from 'react';
import { REACT, pantallaDe } from '../nucleo/modulos';

function Cargando() {
  return <div className="panel-cargando" role="progressbar" aria-label="Cargando módulo"></div>;
}

export default function Contenido({ ruta, sesion, ir }) {
  const Modulo = REACT[pantallaDe(ruta)];
  return (
    <main className="panel-area">
      {Modulo ? (
        <div className="panel-modulo">
          <Suspense fallback={<Cargando />}><Modulo sesion={sesion} ir={ir} ruta={ruta} /></Suspense>
        </div>
      ) : <Cargando />}
    </main>
  );
}
