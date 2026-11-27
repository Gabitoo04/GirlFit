// Avisos sin leer por módulo, compartidos entre la campana (que los carga en tiempo real) y el menú lateral (que
// muestra un circulito con el número en cada módulo). Al entrar a un módulo, sus avisos se marcan como leídos.
import { useEffect, useState } from 'react';
import { api } from './api';

let porModulo = {};
const oyentes = new Set();
const avisar = () => oyentes.forEach(f => f(porModulo));
const oyentesLista = new Set(); // la campana: repinta su lista cuando se leen los avisos de un módulo
export function alLeerModulo(fn) { oyentesLista.add(fn); return () => oyentesLista.delete(fn); }

// La campana llama a esto cada vez que recibe la lista del servidor
export function ponerAvisos(datos) {
  porModulo = (datos && datos.por_modulo) || {};
  avisar();
}

export function useAvisosModulos() {
  const [v, setV] = useState(porModulo);
  useEffect(() => { oyentes.add(setV); setV(porModulo); return () => oyentes.delete(setV); }, []);
  return v;
}

// Entró al módulo: sus avisos quedan leídos. Devuelve la lista nueva (la campana la pinta) o null si no había nada.
const enCurso = new Set();
export async function leerAvisosDe(modulo) {
  if (!modulo || !porModulo[modulo] || enCurso.has(modulo)) return null;
  enCurso.add(modulo);
  try {
    const d = await api('/api/notificaciones/modulo/leidas', { metodo: 'POST', cuerpo: { modulo } });
    ponerAvisos(d);
    oyentesLista.forEach(f => f(d));
    return d;
  } catch (e) { return null; } finally { enCurso.delete(modulo); }
}
