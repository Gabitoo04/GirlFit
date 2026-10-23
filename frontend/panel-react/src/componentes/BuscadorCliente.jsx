// Elegir una clienta sin cargar la lista completa: escribe nombre, DNI o correo y el servidor devuelve
// solo las 10 primeras coincidencias (activas). Sin texto, muestra las 10 más recientes.
// Con una sola coincidencia queda elegida sola. Se usa en Asistencias, Pagos, Membresías y Productos.
//   <BuscadorCliente id="pago_usuario" valor={id} alCambiar={(id, clienta) => ...} inicial={{ id, nombre, documento }} />
import { useEffect, useRef, useState } from 'react';
import { api } from '../nucleo/api';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { Buscador, nombrePropio } from './Ui.jsx';

const POR_PAGINA = 10;
const texto = (c) => `${nombrePropio(c.nombre)}${c.documento ? ` · DNI ${c.documento}` : ''}`;

export default function BuscadorCliente({
  id, idBuscar, etiqueta = 'Cliente', valor, alCambiar, inicial = null,
  deshabilitado = false, requerido = true, enFila = false, clase = 'mb-3'
}) {
  const [busqueda, setBusqueda] = useState('');
  const [resultado, setResultado] = useState(null); // null = cargando, 'error' = falló, { filas, total }
  const [version, setVersion] = useState(0);
  const conocidas = useRef(new Map()); // id -> clienta (para mostrar la elegida aunque no esté en los resultados)
  const avisar = useRef(alCambiar);
  avisar.current = alCambiar;
  if (inicial && inicial.id) conocidas.current.set(String(inicial.id), inicial);
  const [, setConocidaNueva] = useState(0);

  // Elegida desde afuera (p. ej. "Ir a cobrar") y todavía desconocida: se pide solo esa
  useEffect(() => {
    if (!valor || conocidas.current.has(String(valor))) return undefined;
    let vigente = true;
    api(`/api/clientes?${new URLSearchParams({ pagina: 1, por_pagina: 1, id: valor })}`)
      .then(d => { if (vigente && d.filas[0]) { conocidas.current.set(String(valor), d.filas[0]); setConocidaNueva(n => n + 1); } })
      .catch(() => { /* se queda sin nombre: igual se puede buscar */ });
    return () => { vigente = false; };
  }, [valor]);

  useTiempoReal(['cuentas'], () => setVersion(v => v + 1));

  useEffect(() => {
    let vigente = true;
    const q = busqueda.trim();
    const espera = setTimeout(async () => {
      try {
        const d = await api(`/api/clientes?${new URLSearchParams({ pagina: 1, por_pagina: POR_PAGINA, activos: 1, q })}`);
        if (!vigente) return;
        d.filas.forEach(c => conocidas.current.set(String(c.id), c));
        setResultado({ filas: d.filas, total: d.total });
        if (q && d.filas.length === 1) avisar.current(String(d.filas[0].id), d.filas[0]); // una sola: queda elegida
      } catch (e) { if (vigente) setResultado('error'); }
    }, q ? 300 : 0);
    return () => { vigente = false; clearTimeout(espera); };
  }, [busqueda, version]);

  const filas = resultado && resultado !== 'error' ? resultado.filas : [];
  const elegida = valor ? conocidas.current.get(String(valor)) : null;
  const opciones = elegida && !filas.some(c => String(c.id) === String(valor)) ? [elegida, ...filas] : filas;
  const q = busqueda.trim();
  const vacio = resultado === null ? 'Cargando clientes…'
    : resultado === 'error' ? 'No se pudieron cargar los clientes'
      : q && !filas.length ? 'Nadie coincide con la búsqueda' : 'Selecciona un cliente…';
  const nota = resultado && resultado !== 'error'
    ? (q ? `${resultado.total === 1 ? '1 coincidencia' : `${resultado.total} coincidencias`}${resultado.total > POR_PAGINA ? ` · se muestran ${POR_PAGINA}, escribe más para afinar` : ''}`
      : resultado.total > POR_PAGINA ? `Los ${POR_PAGINA} más recientes de ${resultado.total} · escribe para buscar` : '')
    : '';

  const campoBuscar = (
    <>
      <label htmlFor={idBuscar || `${id}_buscar`} className="form-label">Buscar {etiqueta.toLowerCase()}</label>
      <Buscador id={idBuscar || `${id}_buscar`} valor={busqueda} alCambiar={setBusqueda} placeholder="Nombre, DNI o correo" ancho="100%" />
    </>
  );
  const campoElegir = (
    <>
      <label htmlFor={id} className="form-label">
        {etiqueta}{requerido ? ' *' : ''}{nota ? <span className="text-muted small ms-2">{nota}</span> : null}
      </label>
      <select className="form-select" id={id} required={requerido} disabled={deshabilitado} value={valor ? String(valor) : ''}
        onChange={(e) => avisar.current(e.target.value, conocidas.current.get(e.target.value) || null)}>
        <option value="" disabled>{vacio}</option>
        {opciones.map(c => <option key={c.id} value={String(c.id)}>{texto(c)}</option>)}
      </select>
    </>
  );

  if (deshabilitado) return <div className={clase}>{campoElegir}</div>;
  return enFila
    ? <div className={`row g-3 ${clase}`}><div className="col-md-5">{campoBuscar}</div><div className="col-md-7">{campoElegir}</div></div>
    : <div className={clase}><div className="mb-2">{campoBuscar}</div>{campoElegir}</div>;
}
