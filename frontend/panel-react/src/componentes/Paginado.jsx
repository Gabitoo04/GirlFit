// Listados paginados (Clientes, Pagos, Membresías): la API recibe ?pagina=&por_pagina=&q= y devuelve
// { filas, total, pagina, paginas, por_pagina }. La búsqueda se hace en el servidor (en todas las páginas).
//   const lista = usePaginado('/api/clientes');
//   <input value={lista.q} onChange={e => lista.buscar(e.target.value)} />
//   {lista.filas.map(...)}   <ControlesPagina lista={lista} />
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../nucleo/api';

export function usePaginado(url, { porPagina = 10, extra = {} } = {}) {
  const [datos, setDatos] = useState(null); // respuesta completa del servidor (null = cargando)
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const estado = useRef({ pagina: 1, q: '' });
  const extraTexto = JSON.stringify(extra);

  const cargar = useCallback(async (pagina = estado.current.pagina) => {
    estado.current.pagina = Math.max(1, pagina);
    const params = new URLSearchParams({ pagina: estado.current.pagina, por_pagina: porPagina, q: estado.current.q, ...JSON.parse(extraTexto) });
    try {
      const d = await api(`${url}?${params}`);
      if (!d.filas.length && d.total > 0 && estado.current.pagina > 1) return cargar(d.paginas); // quedó vacía (p. ej. tras eliminar)
      setDatos(d);
      setError('');
      return d;
    } catch (e) { setError(e.message); return null; }
  }, [url, porPagina, extraTexto]);

  useEffect(() => { cargar(1); }, [cargar]);

  // Buscar: espera a que se deje de escribir (350 ms) y vuelve a la página 1
  const espera = useRef(null);
  const buscar = (texto) => {
    setQ(texto);
    clearTimeout(espera.current);
    espera.current = setTimeout(() => { estado.current.q = texto.trim(); cargar(1); }, 350);
  };
  useEffect(() => () => clearTimeout(espera.current), []);

  return { datos, filas: datos ? datos.filas : [], error, q, buscar, irA: cargar, recargar: () => cargar(estado.current.pagina), cargando: datos === null && !error };
}

// Listas que ya están en pantalla (pocas filas por consulta): se muestran de a 10 con los mismos controles.
// Si los datos cambian de tamaño (búsqueda, filtro), vuelve a la página 1.
export function usePaginaLocal(filas, porPagina = 10) {
  const [pagina, setPagina] = useState(1);
  const lista = Array.isArray(filas) ? filas : [];
  const [largo, setLargo] = useState(lista.length);
  if (largo !== lista.length) { setLargo(lista.length); setPagina(1); }
  const paginas = Math.max(1, Math.ceil(lista.length / porPagina));
  const actual = Math.min(pagina, paginas);
  return {
    filas: lista.slice((actual - 1) * porPagina, actual * porPagina),
    datos: { total: lista.length, pagina: actual, por_pagina: porPagina, paginas },
    q: '', irA: setPagina, local: true
  };
}

// local: si todo entra en una página, no se muestran los controles
export function ControlesPagina({ lista }) {
  const d = lista.datos;
  if (!d) return null;
  if (lista.local && d.total <= d.por_pagina) return null;
  const desde = d.total ? (d.pagina - 1) * d.por_pagina + 1 : 0;
  const hasta = Math.min(d.total, d.pagina * d.por_pagina);
  const q = lista.q.trim();
  return (
    <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mt-3">
      <small className="text-muted">{d.total ? `Mostrando ${desde}–${hasta} de ${d.total}` : 'Sin resultados'}{q ? ` para "${q}"` : ''}</small>
      <div className="btn-group btn-group-sm">
        <button type="button" className="btn btn-outline-secondary" disabled={d.pagina <= 1} onClick={() => lista.irA(d.pagina - 1)}><i className="fas fa-chevron-left"></i> Anterior</button>
        <span className="btn btn-outline-secondary disabled">Página {d.pagina} de {d.paginas}</span>
        <button type="button" className="btn btn-outline-secondary" disabled={d.pagina >= d.paginas} onClick={() => lista.irA(d.pagina + 1)}>Siguiente <i className="fas fa-chevron-right"></i></button>
      </div>
    </div>
  );
}
