// Tiempo real: el servidor avisa por el canal "/web" qué áreas cambiaron (backend/src/sockets/web.js) y cada
// módulo vuelve a pedir solo lo suyo. Una sola conexión para todo el panel.
//   useTiempoReal(['sedes', 'entrenadoras'], cargar)
import { useEffect, useRef, useState } from 'react';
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
    // Al volver la conexión (servidor reiniciado, internet que regresa) se recarga todo lo del módulo: pudo cambiar algo
    const alVolver = () => fn.current(lista);
    const s = conexion();
    s.on('actualizado', oyente);
    s.io.on('reconnect', alVolver);
    return () => { s.off('actualizado', oyente); s.io.off('reconnect', alVolver); };
  }, [clave]);
}

// ¿Hay conexión con el servidor? Para el aviso "Reconectando…" (solo si el corte dura más de 2 segundos)
export function useConexion() {
  const [cortada, setCortada] = useState(false);
  useEffect(() => {
    const s = conexion();
    let espera = null;
    const caida = () => { clearTimeout(espera); espera = setTimeout(() => setCortada(true), 2000); };
    const volvio = () => { clearTimeout(espera); setCortada(false); };
    s.on('disconnect', caida);
    s.on('connect', volvio);
    return () => { clearTimeout(espera); s.off('disconnect', caida); s.off('connect', volvio); };
  }, []);
  return !cortada;
}
