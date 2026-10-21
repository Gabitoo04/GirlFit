// Navegación sin recargar. La barra del navegador queda siempre en /dashboard (pedido del docente); el módulo
// actual se recuerda en la pestaña (F5 vuelve a él) y Atrás/Adelante funcionan con el historial del navegador.
import { useCallback, useEffect, useState } from 'react';
import { pantallaDe } from './modulos';
import { puede } from './sesion';

const FIJA = '/dashboard';
const CLAVE = 'girlfit_marco_sistema'; // la misma que usaba el marco antiguo
const leer = () => { try { return sessionStorage.getItem(CLAVE); } catch (e) { return null; } };
const guardar = (r) => { try { sessionStorage.setItem(CLAVE, r); } catch (e) { /* sin almacenamiento */ } };

// "/views/clientes.html?x=1#y" -> "/clientes?x=1#y"
function normalizar(ruta) {
  const u = new URL(ruta, window.location.origin);
  return '/' + pantallaDe(ruta) + u.search + u.hash;
}

export function useNavegacion(sesion) {
  const permitida = useCallback((ruta) => {
    const p = ruta && pantallaDe(ruta);
    return p && puede(sesion, p) ? normalizar(ruta) : null;
  }, [sesion]);
  const primera = () => '/' + ((sesion.opciones || []).find(o => pantallaDe('/' + o)) || 'dashboard');

  const [ruta, setRuta] = useState(() => {
    const pedida = window.location.pathname === FIJA ? null : window.location.pathname + window.location.search + window.location.hash;
    return permitida(pedida) || permitida(leer()) || permitida(FIJA) || primera();
  });

  useEffect(() => {
    window.history.replaceState({ gfPanel: ruta }, '', FIJA);
    guardar(ruta);
    const alVolver = (e) => {
      const r = e.state && permitida(e.state.gfPanel);
      if (r) { setRuta(r); guardar(r); }
    };
    window.addEventListener('popstate', alVolver);
    return () => window.removeEventListener('popstate', alVolver);
    // Solo al abrir el panel
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ir = useCallback((destino) => {
    const r = permitida(destino);
    if (!r) return false;
    if (r !== (window.history.state && window.history.state.gfPanel)) window.history.pushState({ gfPanel: r }, '', FIJA);
    setRuta(r);
    guardar(r);
    document.body.classList.remove('menu-movil-abierto');
    document.documentElement.classList.remove('menu-asomado');
    return true;
  }, [permitida]);

  // Los enlaces de los módulos antiguos (dentro del marco) llaman aquí (frontend/panel/js/common.js)
  useEffect(() => {
    window.GF_marcoIr = ir;
    return () => { delete window.GF_marcoIr; };
  }, [ir]);

  return { ruta, ir };
}
