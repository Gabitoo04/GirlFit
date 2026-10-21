// Tiempo real: el servidor avisa por el canal "/web" qué áreas cambiaron (backend/src/sockets/web.js) y cada
// módulo vuelve a pedir solo lo suyo. Una sola conexión para todo el panel.
//   useTiempoReal(['sedes', 'entrenadoras'], cargar)
import { useEffect, useRef } from 'react';
import { io } from 'socket.io-client';

let socket = null;
const conexion = () => socket || (socket = io('/web', { transports: ['websocket', 'polling'] }));

export function useTiempoReal(areas, alCambiar) {
  const fn = useRef(alCambiar);
  fn.current = alCambiar;
  const clave = areas.join(',');
  useEffect(() => {
    const lista = clave.split(',');
    const oyente = (d) => { if (d && d.areas && d.areas.some(a => lista.includes(a))) fn.current(d.areas); };
    const s = conexion();
    s.on('actualizado', oyente);
    return () => { s.off('actualizado', oyente); };
  }, [clave]);
}
