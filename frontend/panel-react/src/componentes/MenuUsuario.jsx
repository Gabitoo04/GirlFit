// Menú del avatar (arriba a la derecha): turno del día, Mi perfil y Cerrar sesión. Misma apariencia y
// comportamiento que el panel antiguo (frontend/panel/js/menu.js, clases gf-usuario-*).
// "Mi perfil" reutiliza la ventana de siempre (frontend/panel/js/miPerfil.js), que se carga al abrirla.
import { useEffect, useRef, useState } from 'react';
import { api } from '../nucleo/api';
import { Swal, toast } from '../nucleo/avisos';

const horas = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);
const iniciales = (nombre) => String(nombre || '').trim().split(/\s+/).slice(0, 2).map(p => p[0] || '').join('').toUpperCase() || '?';

async function cerrarSesion() {
  try { sessionStorage.removeItem('girlfit_sesion_menu'); } catch (e) { /* sin almacenamiento */ }
  try { await fetch('/api/logout', { method: 'POST' }); } catch (e) { /* igual sale */ }
  window.location.replace('/login.html');
}

function Avatar({ foto, nombre, grande }) {
  return (
    <span className={`gf-avatar${grande ? ' grande' : ''}`} aria-hidden="true">
      {foto ? <img src={foto} alt="" /> : <span>{iniciales(nombre)}</span>}
    </span>
  );
}

export default function MenuUsuario({ sesion }) {
  const [abierto, setAbierto] = useState(false);
  const [turno, setTurno] = useState(null);
  const [foto, setFoto] = useState(sesion.foto);
  const caja = useRef(null);

  // Mi perfil (ventana antigua) avisa cuando cambia la foto
  useEffect(() => {
    window.GF_pintarAvatar = (nueva) => setFoto(nueva || null);
    return () => { delete window.GF_pintarAvatar; };
  }, []);

  useEffect(() => {
    if (!abierto) return undefined;
    api('/api/mi-perfil/turno').then(setTurno).catch(() => setTurno(null));
    const fuera = (e) => { if (!caja.current.contains(e.target)) setAbierto(false); };
    const tecla = (e) => { if (e.key === 'Escape') setAbierto(false); };
    document.addEventListener('click', fuera);
    document.addEventListener('keydown', tecla);
    return () => { document.removeEventListener('click', fuera); document.removeEventListener('keydown', tecla); };
  }, [abierto]);

  const terminarTurno = () => api('/api/mi-perfil/turno/terminar', { metodo: 'POST' });

  async function accion(que) {
    setAbierto(false);
    if (que === 'iniciar') {
      try {
        const d = await api('/api/mi-perfil/turno/iniciar', { metodo: 'POST' });
        Swal.fire({ icon: 'success', title: 'Turno iniciado', text: `Entrada registrada a las ${d.hora}. ¡Buen turno!`, timer: 3000 });
      } catch (e) { Swal.fire('No se pudo', e.message, 'error'); }
    } else if (que === 'turno') {
      const r = await Swal.fire({ title: '¿Terminar tu turno?', text: 'Se registra tu hora de salida de hoy.', icon: 'question', showCancelButton: true, confirmButtonText: 'Sí, terminar turno', cancelButtonText: 'Cancelar' });
      if (!r.isConfirmed) return;
      try {
        const t = await terminarTurno();
        Swal.fire({ icon: 'success', title: 'Turno terminado', text: `De ${t.desde} a ${t.hasta} (${horas(t.minutos)}). ¡Hasta pronto!`, timer: 3500 });
      } catch (e) { Swal.fire('No se pudo', e.message, 'error'); }
    } else if (que === 'salir') {
      // Con el turno abierto, pregunta si también termina el turno
      let t = null;
      try { t = await api('/api/mi-perfil/turno'); } catch (e) { t = null; }
      if (!t || !t.abierto) return cerrarSesion();
      const r = await Swal.fire({
        title: '¿Terminas tu turno?', text: `Estás en turno desde las ${t.desde}.`, icon: 'question',
        showDenyButton: true, showCancelButton: true,
        confirmButtonText: 'Marcar salida y cerrar sesión', denyButtonText: 'Solo cerrar sesión', cancelButtonText: 'Cancelar'
      });
      if (r.isConfirmed) { try { await terminarTurno(); } catch (e) { /* igual cierra sesión */ } }
      if (r.isConfirmed || r.isDenied) cerrarSesion();
    } else if (que === 'perfil') {
      window.Swal = Swal; // la ventana antigua usa estas dos
      window.showToast = (m, tipo) => toast(m, tipo);
      if (window.GF_abrirMiPerfil) return window.GF_abrirMiPerfil();
      const sc = document.createElement('script');
      sc.src = '/js/miPerfil.js?v=20261020p';
      sc.onload = () => window.GF_abrirMiPerfil && window.GF_abrirMiPerfil();
      document.body.appendChild(sc);
    }
  }

  const enTurno = turno && turno.abierto;
  return (
    <div className={`gf-usuario${abierto ? ' abierto' : ''}`} ref={caja}>
      <button type="button" className="gf-usuario-btn" aria-haspopup="menu" aria-expanded={abierto} title="Mi cuenta" onClick={() => setAbierto(a => !a)}>
        <span className="gf-usuario-texto"><span className="user-display-name">{sesion.nombre}</span><span className="user-display-profile">{sesion.perfil}</span></span>
        <Avatar foto={foto} nombre={sesion.nombre} />
        <i className="fas fa-chevron-down gf-usuario-flecha" aria-hidden="true"></i>
      </button>
      {abierto ? (
        <div className="gf-usuario-menu" role="menu">
          <div className="gf-usuario-cabecera">
            <Avatar foto={foto} nombre={sesion.nombre} grande />
            <div><strong className="user-display-name">{sesion.nombre}</strong><small className="user-display-profile">{sesion.perfil}</small></div>
          </div>
          {turno && (turno.abierto || turno.minutos_hoy) ? (
            <div className={`gf-usuario-turno${enTurno ? ' activo' : ''}`}>
              {enTurno
                ? <><i className="fas fa-circle"></i> En turno desde las {turno.desde} · hoy {horas(turno.minutos_hoy)}</>
                : <><i className="far fa-circle"></i> Hoy trabajaste {horas(turno.minutos_hoy)}</>}
            </div>
          ) : null}
          {turno && !turno.abierto && turno.manual ? <button type="button" role="menuitem" onClick={() => accion('iniciar')}><i className="fas fa-sign-in-alt"></i> Iniciar mi turno</button> : null}
          {enTurno ? <button type="button" role="menuitem" onClick={() => accion('turno')}><i className="fas fa-door-open"></i> Terminar mi turno</button> : null}
          <button type="button" role="menuitem" onClick={() => accion('perfil')}><i className="fas fa-user-circle"></i> Mi perfil</button>
          <div className="gf-usuario-linea"></div>
          <button type="button" role="menuitem" className="salir" onClick={() => accion('salir')}><i className="fas fa-sign-out-alt"></i> Cerrar sesión</button>
        </div>
      ) : null}
    </div>
  );
}
