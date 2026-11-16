// Centro de notificaciones (campana junto a la foto). Muestra los avisos de los módulos que el usuario puede usar
// (el servidor filtra). En tiempo real: cuando llega uno nuevo, el contador sube y la campana se mueve.
// Misma apariencia que el panel antiguo (frontend/panel/js/notificaciones.js, clases gf-notif-*).
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../nucleo/api';
import { useTiempoReal } from '../nucleo/tiempoReal';

const ICONOS = { inscripcion: 'fa-user-plus', renovacion: 'fa-sync-alt', pedido: 'fa-shopping-bag', stock: 'fa-box-open', vencimiento: 'fa-calendar-times', reclamo: 'fa-book', permanencia: 'fa-hourglass-half', comprobante: 'fa-mobile-alt' };
const hace = (f) => {
  const s = Math.max(0, (Date.now() - new Date(f).getTime()) / 1000);
  if (s < 60) return 'ahora';
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  const d = Math.floor(s / 86400);
  return d === 1 ? 'ayer' : `hace ${d} días`;
};

export default function Campana({ ir }) {
  const [datos, setDatos] = useState({ no_leidas: 0, notificaciones: null });
  const [abierta, setAbierta] = useState(false);
  const [sonando, setSonando] = useState(false);
  const caja = useRef(null);
  const ultimas = useRef(null);

  const pintar = useCallback((d) => {
    if (ultimas.current !== null && d.no_leidas > ultimas.current) { // llegó una nueva: la campana se mueve
      setSonando(false);
      requestAnimationFrame(() => setSonando(true));
    }
    ultimas.current = d.no_leidas;
    setDatos(d);
  }, []);
  const cargar = useCallback(() => api('/api/notificaciones').then(pintar).catch(() => {}), [pintar]);

  useEffect(() => {
    cargar();
    const t = setInterval(() => { if (!caja.current || !caja.current.classList.contains('abierto')) cargar(); }, 5 * 60 * 1000);
    return () => clearInterval(t);
  }, [cargar]);
  useTiempoReal(['notificaciones'], cargar);

  useEffect(() => {
    if (!abierta) return undefined;
    const fuera = (e) => { if (!caja.current.contains(e.target)) setAbierta(false); };
    const tecla = (e) => { if (e.key === 'Escape') setAbierta(false); };
    document.addEventListener('click', fuera);
    document.addEventListener('keydown', tecla);
    return () => { document.removeEventListener('click', fuera); document.removeEventListener('keydown', tecla); };
  }, [abierta]);

  const marcarTodas = () => api('/api/notificaciones/leidas', { metodo: 'POST' }).then(pintar).catch(() => {});
  const abrirAviso = async (x) => {
    try { await api(`/api/notificaciones/${x.id}/leida`, { metodo: 'POST' }); } catch (e) { /* igual navega */ }
    setAbierta(false);
    if (x.enlace && x.enlace !== '#' && ir(x.enlace)) return;
    cargar();
  };

  const n = datos.no_leidas;
  return (
    <div className={`gf-notif${abierta ? ' abierto' : ''}`} ref={caja}>
      <button type="button" className={`gf-notif-btn${sonando ? ' sonando' : ''}`} aria-haspopup="true" aria-expanded={abierta}
        aria-label={n ? `Notificaciones: ${n} sin leer` : 'Notificaciones'} title="Notificaciones" onClick={() => setAbierta(a => !a)}>
        <i className="fas fa-bell"></i>{n ? <span className="gf-notif-cuenta">{n > 9 ? '9+' : n}</span> : null}
      </button>
      {abierta ? (
        <div className="gf-notif-panel">
          <div className="gf-notif-cabecera">
            <strong>Notificaciones</strong>
            {n ? <button type="button" className="gf-notif-todas" onClick={marcarTodas}>Marcar todas como leídas</button> : null}
          </div>
          <div className="gf-notif-lista">
            {datos.notificaciones === null ? <p className="gf-notif-vacio">Cargando…</p>
              : !datos.notificaciones.length ? <p className="gf-notif-vacio"><i className="far fa-bell-slash"></i> No tienes notificaciones</p>
                : datos.notificaciones.map(x => (
                  <a key={x.id} role="link" tabIndex={0} className={`gf-notif-item${x.leida ? '' : ' nueva'}`}
                    onClick={() => abrirAviso(x)} onKeyDown={(e) => { if (e.key === 'Enter') abrirAviso(x); }}>
                    <span className={`gf-notif-icono tipo-${x.tipo}`}><i className={`fas ${ICONOS[x.tipo] || 'fa-bell'}`}></i></span>
                    <span className="gf-notif-texto"><strong>{x.titulo}</strong>{x.detalle ? <small>{x.detalle}</small> : null}<em>{hace(x.creado_en)}</em></span>
                  </a>
                ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
