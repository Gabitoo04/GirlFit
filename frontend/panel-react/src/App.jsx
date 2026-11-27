// Armazón del panel: menú lateral fijo + zona del módulo. Comprueba la sesión al abrir (sin sesión -> login).
import { useEffect, useRef, useState } from 'react';
import { cargarSesion } from './nucleo/sesion';
import { useNavegacion } from './nucleo/navegacion';
import { pantallaDe } from './nucleo/modulos';
import { alternarMenu, cerrarMenu, recienAsomado } from './nucleo/menuLateral';
import { useConexion, useTiempoReal } from './nucleo/tiempoReal';
import { useAvisosModulos, leerAvisosDe } from './nucleo/avisosModulos';
import Menu from './componentes/Menu.jsx';
import Contenido from './componentes/Contenido.jsx';
import Paleta from './componentes/Paleta.jsx';
import './panel.css';
import './estilos/tema.css'; // diseño del prototipo de Claude Design (va al final: manda sobre los estilos viejos)

export default function App() {
  const [sesion, setSesion] = useState(null);
  useEffect(() => { cargarSesion().then(setSesion).catch(() => window.location.replace('/login.html')); }, []);
  return sesion ? <Panel sesion={sesion} /> : null;
}

function Panel({ sesion }) {
  const { ruta, ir } = useNavegacion(sesion);
  const zona = useRef(null);
  const [buscando, setBuscando] = useState(false); // buscador rápido (Ctrl+K)

  // Circulitos del menú: al estar en un módulo, sus avisos quedan leídos (también los que llegan mientras está ahí)
  const avisos = useAvisosModulos();
  const pantalla = pantallaDe(ruta);
  const pendientesAqui = avisos[pantalla] || 0;
  useEffect(() => { if (pendientesAqui) leerAvisosDe(pantalla); }, [pantalla, pendientesAqui]);

  // Ctrl+K (o Cmd+K) abre el buscador desde cualquier módulo
  useEffect(() => {
    const alTeclear = (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); setBuscando(true); }
    };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, []);

  // Equipo revocado por el Admin (Configuración -> equipos autorizados): sale del panel al instante
  useTiempoReal(['equipos'], () => {
    fetch('/api/session').then(r => { if (r.status === 403) window.location.reload(); }).catch(() => {});
  });

  // ☰ y "tocar fuera cierra el menú" también desde los módulos antiguos (dentro del marco)
  useEffect(() => {
    window.GF_alternarMenu = alternarMenu;
    window.GF_cerrarMenu = cerrarMenu;
    const alTocar = (e) => { if (!e.target.closest('.sidebar, #btn-toggle-sidebar')) cerrarMenu(); }; // el ☰ abre, no cierra
    document.addEventListener('click', alTocar);
    return () => { delete window.GF_alternarMenu; delete window.GF_cerrarMenu; document.removeEventListener('click', alTocar); };
  }, []);

  // Modo oculto: el menú sale al acercar el mouse al borde izquierdo y se esconde al alejarse
  useEffect(() => {
    const clases = document.documentElement.classList;
    const sidebar = document.querySelector('.sidebar');
    let temporizador = null;
    const asomar = () => { if (clases.contains('menu-oculto')) clases.add('menu-asomado'); };
    const quedarse = () => clearTimeout(temporizador);
    const esconder = () => {
      clearTimeout(temporizador);
      temporizador = setTimeout(() => { if (!sidebar.matches(':hover') && !recienAsomado()) clases.remove('menu-asomado'); }, 300);
    };
    zona.current.addEventListener('mouseenter', asomar);
    sidebar.addEventListener('mouseenter', quedarse);
    sidebar.addEventListener('mouseleave', esconder);
    return () => { clearTimeout(temporizador); sidebar.removeEventListener('mouseenter', quedarse); sidebar.removeEventListener('mouseleave', esconder); };
  }, []);

  // Tema oscuro o modo del menú cambiados desde un módulo antiguo (otra página): se aplican aquí también
  useEffect(() => {
    const alCambiar = (e) => {
      const clases = document.documentElement.classList;
      if (e.key === 'girlfit_theme') clases.toggle('dark-theme', e.newValue === 'dark');
      if (e.key === 'girlfit_menu_modo') {
        clases.remove('menu-iconos', 'menu-oculto', 'menu-asomado');
        if (e.newValue === 'iconos') clases.add('menu-iconos');
      }
    };
    window.addEventListener('storage', alCambiar);
    return () => window.removeEventListener('storage', alCambiar);
  }, []);

  return (
    <>
      <AvisoConexion />
      <Menu sesion={sesion} actual={pantallaDe(ruta)} ir={ir} abrirBuscador={() => setBuscando(true)} />
      <Contenido ruta={ruta} sesion={sesion} ir={ir} />
      <div className="zona-menu" ref={zona} aria-hidden="true"></div>
      <Paleta sesion={sesion} ir={ir} abierta={buscando} cerrar={() => setBuscando(false)} />
    </>
  );
}

// Aviso arriba mientras no hay conexión con el servidor (se reinicia o se cortó el internet). Al volver, los módulos
// recargan sus datos solos.
function AvisoConexion() {
  const conectado = useConexion();
  if (conectado) return null;
  return <div className="gf-sin-conexion" role="status"><span className="spinner-border spinner-border-sm me-2"></span>Reconectando con el servidor… lo que estás viendo puede no estar al día.</div>;
}
