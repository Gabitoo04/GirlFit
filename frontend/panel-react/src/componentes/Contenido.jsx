// Zona del módulo (a la derecha del menú).
//  - Módulo ya pasado a React (nucleo/modulos.js -> REACT): se dibuja directo.
//  - Módulo antiguo: su página de siempre dentro de un marco (frontend/panel/views/*.html), sin su menú.
// Los últimos módulos antiguos abiertos quedan cargados en segundo plano: volver a ellos es inmediato. El módulo
// nuevo se carga detrás del actual y se muestra recién cuando ya está dibujado (sin pantalla en blanco).
import { Suspense, useEffect, useState } from 'react';
import { REACT, SIN_MEMORIA, pantallaDe } from '../nucleo/modulos';

const MAXIMO = 4; // marcos antiguos que se guardan abiertos

function Cargando() {
  return <div className="panel-cargando" role="progressbar" aria-label="Cargando módulo"></div>;
}

export default function Contenido({ ruta, sesion, ir }) {
  const pantalla = pantallaDe(ruta);
  const Modulo = REACT[pantalla];

  // Marcos antiguos: [{ pantalla, ruta, listo }], el último es el más reciente
  const [marcos, setMarcos] = useState([]);
  // Lo que se ve: el módulo pedido si ya está listo; si no, el anterior (mientras carga el nuevo)
  const [visible, setVisible] = useState(null);

  useEffect(() => {
    if (Modulo) { setVisible(pantalla); return; }
    setMarcos((lista) => {
      const previo = lista.find(m => m.pantalla === pantalla);
      let otros = lista.filter(m => m.pantalla !== pantalla);
      // Los que no deben quedar en segundo plano (cámara) se cierran al salir
      otros = otros.filter(m => !SIN_MEMORIA.has(m.pantalla) || m.pantalla === visible);
      // Mismo módulo con otra dirección (por ejemplo, desde una notificación): se vuelve a cargar
      const nuevo = previo && previo.ruta === ruta ? previo : { pantalla, ruta, listo: false };
      return [...otros, nuevo].slice(-MAXIMO);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ruta]);

  useEffect(() => {
    const m = marcos.find(x => x.pantalla === pantalla);
    if (m && m.listo) setVisible(pantalla);
  }, [marcos, pantalla]);

  const alCargar = (p, e) => {
    setMarcos(lista => lista.map(m => (m.pantalla === p ? { ...m, listo: true } : m)));
    try { e.target.contentWindow.focus(); } catch (err) { /* sin acceso */ }
  };

  const cargando = !Modulo && visible !== pantalla;
  return (
    <main className="panel-area">
      {cargando ? <Cargando /> : null}
      {marcos.map(m => (
        <iframe
          key={m.pantalla + '|' + m.ruta}
          src={m.ruta}
          title={m.pantalla}
          className={`panel-marco${m.pantalla === visible && !Modulo ? ' visible' : ''}`}
          allow="camera; microphone; fullscreen; payment; clipboard-write; publickey-credentials-get; publickey-credentials-create"
          onLoad={(e) => alCargar(m.pantalla, e)}
        />
      ))}
      {Modulo ? (
        <div className="panel-modulo">
          <Suspense fallback={<Cargando />}><Modulo sesion={sesion} ir={ir} ruta={ruta} /></Suspense>
        </div>
      ) : null}
    </main>
  );
}
