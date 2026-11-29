// Centro de notificaciones (campana junto a la foto). Muestra los avisos de los módulos que el usuario puede usar
// (el servidor filtra). En tiempo real: cuando llega uno nuevo, el contador sube y la campana se mueve.
// Misma apariencia que el panel antiguo (frontend/panel/js/notificaciones.js, clases gf-notif-*).
// Aviso de lo nuevo: suena (nucleo/sonido.js), aparece una tarjeta arriba a la derecha en cualquier pantalla y, si el
// panel está en otra pestaña y se dio permiso, también un aviso de Windows. Sonido y avisos se apagan desde la campana.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../nucleo/api';
import { useTiempoReal } from '../nucleo/tiempoReal';
import { ponerAvisos, alLeerModulo } from '../nucleo/avisosModulos';
import { sonar, sonidoActivado, cambiarSonido, avisoSistema, puedeAvisarSistema, permisoSistema, pedirPermisoSistema } from '../nucleo/sonido';

const SEGUNDOS_TARJETA = 10;

const ICONOS = { inscripcion: 'fa-user-plus', renovacion: 'fa-sync-alt', pedido: 'fa-shopping-bag', stock: 'fa-box-open', vencimiento: 'fa-calendar-times', reclamo: 'fa-book', permanencia: 'fa-hourglass-half', inactivas: 'fa-user-clock', comprobante: 'fa-mobile-alt' };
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
  const vistos = useRef(null); // ids ya conocidos: lo que llega después de abrir el panel es "nuevo"
  const [tarjetas, setTarjetas] = useState([]); // avisos emergentes en pantalla
  const [conSonido, setConSonido] = useState(sonidoActivado());
  const [permiso, setPermiso] = useState(permisoSistema());
  const irRef = useRef(ir);
  irRef.current = ir;

  const pintar = useCallback((d) => {
    if (ultimas.current !== null && d.no_leidas > ultimas.current) { // llegó una nueva: la campana se mueve
      setSonando(false);
      requestAnimationFrame(() => setSonando(true));
    }
    ultimas.current = d.no_leidas;
    // Avisos nuevos (no leídos y que no estaban al abrir el panel): suenan y salen como tarjeta
    const lista = d.notificaciones || [];
    if (vistos.current === null) vistos.current = new Set(lista.map(x => x.id));
    else {
      const nuevos = lista.filter(x => !x.leida && !vistos.current.has(x.id));
      lista.forEach(x => vistos.current.add(x.id));
      if (nuevos.length) {
        sonar(nuevos[0].tipo);
        setTarjetas(t => [...nuevos.slice(0, 3).map(x => ({ ...x, hasta: Date.now() + SEGUNDOS_TARJETA * 1000 })), ...t].slice(0, 4));
        nuevos.slice(0, 3).forEach(x => avisoSistema(x.titulo, x.detalle, () => { if (x.enlace) irRef.current(x.enlace); }));
      }
    }
    ponerAvisos(d); // circulitos del menú lateral
    setDatos(d);
  }, []);
  const cargar = useCallback(() => api('/api/notificaciones').then(pintar).catch(() => {}), [pintar]);

  useEffect(() => {
    cargar();
    const t = setInterval(() => { if (!caja.current || !caja.current.classList.contains('abierto')) cargar(); }, 5 * 60 * 1000);
    return () => clearInterval(t);
  }, [cargar]);
  useTiempoReal(['notificaciones'], cargar);
  useEffect(() => alLeerModulo(pintar), [pintar]); // entró a un módulo: sus avisos ya están leídos

  // Las tarjetas se van solas a los 10 segundos (pasar el mouse por encima no las cierra)
  useEffect(() => {
    if (!tarjetas.length) return undefined;
    const t = setTimeout(() => setTarjetas(l => l.filter(x => x.hasta > Date.now())), 1000);
    return () => clearTimeout(t);
  }, [tarjetas]);
  const quitarTarjeta = (id) => setTarjetas(l => l.filter(x => x.id !== id));
  const alternarSonido = () => { const si = !conSonido; cambiarSonido(si); setConSonido(si); };
  const activarSistema = async () => setPermiso(await pedirPermisoSistema());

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
    quitarTarjeta(x.id);
    try { await api(`/api/notificaciones/${x.id}/leida`, { metodo: 'POST' }); } catch (e) { /* igual navega */ }
    setAbierta(false);
    if (x.enlace && x.enlace !== '#' && ir(x.enlace)) return;
    cargar();
  };

  const n = datos.no_leidas;
  return (
    <>
    {tarjetas.length > 0 && !abierta ? (
      <div className="gf-aviso-nuevo-zona" role="status" aria-live="polite">
        {tarjetas.map(x => (
          <div key={x.id} className={`gf-aviso-nuevo tipo-${x.tipo}`}>
            <span className={`gf-notif-icono tipo-${x.tipo}`}><i className={`fas ${ICONOS[x.tipo] || 'fa-bell'}`}></i></span>
            <span className="gf-aviso-nuevo-texto"><strong>{x.titulo}</strong>{x.detalle ? <small>{x.detalle}</small> : null}</span>
            <span className="gf-aviso-nuevo-acciones">
              {x.enlace && x.enlace !== '#' ? <button type="button" className="gf-aviso-nuevo-ver" onClick={() => abrirAviso(x)}>Ver</button> : null}
              <button type="button" className="gf-aviso-nuevo-cerrar" aria-label="Cerrar aviso" onClick={() => quitarTarjeta(x.id)}><i className="fas fa-times"></i></button>
            </span>
          </div>
        ))}
      </div>
    ) : null}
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
          <div className="gf-notif-ajustes">
            <button type="button" className="gf-notif-ajuste" onClick={alternarSonido} aria-pressed={conSonido}>
              <i className={`fas ${conSonido ? 'fa-volume-up' : 'fa-volume-mute'}`}></i>{conSonido ? 'Sonido activado' : 'Sonido apagado'}
            </button>
            {puedeAvisarSistema() && permiso === 'default' ? (
              <button type="button" className="gf-notif-ajuste" onClick={activarSistema}>
                <i className="fas fa-desktop"></i>Avisarme también en otra pestaña
              </button>
            ) : null}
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
    </>
  );
}
