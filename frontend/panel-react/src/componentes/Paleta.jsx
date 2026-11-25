// Buscador rápido (Ctrl+K o el botón "Buscar" del menú): escribe el nombre de un módulo o de lo que buscas
// ("comprobantes de yape", "salidas de efectivo", "número de yape") y Enter te lleva. Solo muestra los módulos que
// la usuaria puede abrir (los mismos permisos del menú). Flechas para moverse, Esc para cerrar.
import { useEffect, useMemo, useRef, useState } from 'react';
import { GRUPOS, MODULOS } from '../nucleo/modulos';
import { puede } from '../nucleo/sesion';

// Otras formas de llamar a lo que hay dentro de cada módulo (así se encuentra aunque no sepa el nombre del módulo)
const ALIAS = [
  ['pagos', 'Cobrar o registrar un pago'], ['pagos', 'Renovar membresía'], ['pagos', 'Comprobantes de Yape por revisar'], ['pagos', 'Anular un pago'], ['pagos', 'Nota de venta'],
  ['tienda_online', 'Pedidos web por recoger'], ['tienda_online', 'Pedidos online de la web y la app'], ['historial_ventas', 'Ventas de la tienda'],
  ['caja', 'Salidas de efectivo'], ['caja', 'Cuadrar caja del día'],
  ['delivery', 'Repartidores'], ['delivery', 'Postulaciones de repartidores'], ['delivery', 'Costo del envío'],
  ['asistencia_live', 'Cámara de ingreso'], ['asistencia_live', 'Reconocimiento facial'], ['asistencias', 'Marcar asistencia a mano'],
  ['clientes', 'Buscar clienta por DNI'], ['clientes', 'Apoderado de una menor'], ['clientes', 'Congelar membresía'],
  ['membresias', 'Precios y ofertas de membresías'], ['rutinas', 'Asignar rutina'], ['rutinas', 'Plantillas de rutina'],
  ['clases', 'Reservas de clases'], ['clases', 'Lista de espera'],
  ['gestion_tienda', 'Número de Yape del gimnasio'], ['gestion_tienda', 'Contacto y redes sociales'], ['gestion_tienda', 'Logo'], ['gestion_tienda', 'Videos del inicio'], ['gestion_tienda', 'Aforo en vivo'],
  ['reportes', 'Membresías por vencer'], ['reportes', 'Clientas que no renovaron'], ['reportes', 'Exportar a Excel'],
  ['auditoria', 'Bitácora de cambios'], ['auditoria', 'Monitor de caja'], ['reclamaciones', 'Libro de reclamaciones'],
  ['usuarios', 'Personal'], ['usuarios', 'Turnos del personal'], ['perfiles', 'Permisos'],
  ['configuracion', 'Equipos autorizados'], ['configuracion', 'Datos de la empresa'], ['configuracion', 'Respaldo de la base de datos']
];
const normal = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export default function Paleta({ sesion, ir, abierta, cerrar }) {
  const [consulta, setConsulta] = useState('');
  const [sel, setSel] = useState(0);
  const campo = useRef(null);
  const lista = useRef(null);

  // Opciones que puede abrir: los módulos (con su grupo) y los atajos de cada uno
  const opciones = useMemo(() => {
    const mods = GRUPOS.flatMap(([grupo, , todos]) => todos.filter(([ruta]) => puede(sesion, ruta))
      .map(([ruta, icono, texto]) => ({ ruta, icono, texto, detalle: grupo || '' })));
    const atajos = ALIAS.filter(([ruta]) => puede(sesion, ruta) && MODULOS[ruta])
      .map(([ruta, texto]) => ({ ruta, icono: MODULOS[ruta].icono, texto, detalle: MODULOS[ruta].texto, atajo: true }));
    return [...mods, ...atajos];
  }, [sesion]);

  const q = normal(consulta).trim();
  const resultados = (q
    ? opciones.filter(o => normal(o.texto + ' ' + o.detalle).includes(q))
      .sort((a, b) => (normal(b.texto).startsWith(q) - normal(a.texto).startsWith(q)) || (a.atajo - b.atajo))
    : opciones.filter(o => !o.atajo)).slice(0, 12);

  useEffect(() => {
    if (!abierta) return;
    setConsulta(''); setSel(0);
    setTimeout(() => campo.current && campo.current.focus(), 0);
  }, [abierta]);
  useEffect(() => { setSel(0); }, [consulta]);
  // Esc cierra aunque el cursor todavía no haya llegado al campo de texto
  useEffect(() => {
    if (!abierta) return undefined;
    const alTeclear = (e) => { if (e.key === 'Escape') { e.preventDefault(); cerrar(); } };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, [abierta, cerrar]);
  useEffect(() => {
    const el = lista.current && lista.current.querySelector('.gf-paleta-item.activo');
    if (el) el.scrollIntoView({ block: 'nearest' });
  }, [sel]);

  if (!abierta) return null;
  const abrir = (o) => { cerrar(); ir('/' + o.ruta); };
  const teclas = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel(s => Math.min(resultados.length - 1, s + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(s => Math.max(0, s - 1)); }
    else if (e.key === 'Enter' && resultados[sel]) { e.preventDefault(); abrir(resultados[sel]); }
  };

  return (
    <div className="gf-paleta-fondo" onMouseDown={(e) => { if (e.target === e.currentTarget) cerrar(); }}>
      <div className="gf-paleta" role="dialog" aria-modal="true" aria-label="Buscar en el panel">
        <div className="gf-paleta-campo">
          <i className="fas fa-search text-muted"></i>
          <input ref={campo} autoFocus value={consulta} onChange={(e) => setConsulta(e.target.value)} onKeyDown={teclas}
            placeholder="¿Qué buscas? Ej.: comprobantes de Yape, caja, rutinas" aria-label="Buscar módulo o acción"
            role="combobox" aria-expanded="true" aria-controls="gf-paleta-lista" aria-activedescendant={resultados[sel] ? `gf-op-${sel}` : undefined} />
          <button type="button" className="btn btn-sm btn-light" onClick={cerrar} aria-label="Cerrar">Esc</button>
        </div>
        <ul className="gf-paleta-lista" id="gf-paleta-lista" role="listbox" ref={lista}>
          {resultados.map((o, i) => (
            <li key={o.ruta + o.texto} role="presentation">
              <button type="button" id={`gf-op-${i}`} role="option" aria-selected={i === sel} className={`gf-paleta-item${i === sel ? ' activo' : ''}`}
                onMouseEnter={() => setSel(i)} onClick={() => abrir(o)}>
                <i className={`fas ${o.icono}`}></i><span>{o.texto}</span><small>{o.detalle}</small>
              </button>
            </li>
          ))}
        </ul>
        {!resultados.length ? <div className="gf-paleta-vacio">No encontramos "{consulta}". Prueba con otra palabra.</div> : null}
        <div className="gf-paleta-pie"><span>↑ ↓ para moverte</span><span>Enter para abrir</span><span>Esc para cerrar</span></div>
      </div>
    </div>
  );
}
