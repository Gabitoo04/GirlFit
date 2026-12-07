// =============================================
// GIRL FIT - Módulo Gestión de Tienda (página web)
// =============================================
// Migrado de frontend/panel/js/gestion_tienda.js. Mismas rutas, cuerpos y mensajes.
//   - Logo activo y galería de logos, enlaces y contacto, aforo en vivo y videos del inicio.
//   - Diseño del prototipo (sección Página web, pestaña "Inicio y contacto"): todo en tarjetas a la izquierda y la
//     vista previa del inicio a la derecha.
//   - Tiempo real: si otra persona cambia logos, contacto, videos o el aforo, se actualiza solo
//     (lo que se está escribiendo sin guardar no se pisa).
import { useCallback, useEffect, useRef, useState } from 'react';
import Pagina from '../componentes/Pagina.jsx';
import { Campo } from '../componentes/Campos.jsx';
import { AccionesFila } from '../componentes/Ui.jsx';
import { Interruptor, VistaPrevia } from '../componentes/SeccionWeb.jsx';
import { api } from '../nucleo/api';
import { advertencia, Swal, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';
import './GestionTienda.css';

import { marca } from '../nucleo/marca';
const CONFIG_VACIA = { whatsapp: '', instagram: '', tiktok: '', facebook: '', telefono: '', correo: '', yape_numero: '', yape_titular: '' };
// Mensaje del servidor, o "Error de conexión" si no hubo respuesta
const mensajeDe = (e) => (e.estado ? e.message : 'Error de conexión');

export default function GestionTienda({ sesion, ir }) {
  // ----- Logos -----
  const [logos, setLogos] = useState(null); // { logos, activo, version }; null = cargando, 'error' = falló
  const [logoNuevo, setLogoNuevo] = useState(null); // data URL del archivo elegido
  const archivoLogo = useRef(null);
  // ----- Enlaces y contacto -----
  const [config, setConfig] = useState(CONFIG_VACIA);
  const configSucia = useRef(false);
  // El delivery (costo y desde cuánto es gratis) se configura en su propio módulo: Delivery → Configuración

  // ----- Aforo -----
  const [aforo, setAforo] = useState({ activo: false, maximo: '', minutos: '' });
  const [aforoAhora, setAforoAhora] = useState('');
  const aforoSucio = useRef(false);
  // ----- Videos -----
  const [videos, setVideos] = useState(null); // null = cargando
  const [falloVideos, setFalloVideos] = useState('');
  const [progreso, setProgreso] = useState(null); // null = sin subida en curso, 0-100
  const archivoVideo = useRef(null);

  const cargarLogos = useCallback(async () => {
    try { setLogos(await api('/api/logos')); } catch (e) { console.error(e); setLogos('error'); }
  }, []);

  const cargarConfig = useCallback(async () => {
    if (configSucia.current) return;
    try {
      const d = await api('/api/config_web');
      if (d) setConfig({ whatsapp: d.whatsapp || '', instagram: d.instagram || '', tiktok: d.tiktok || '', facebook: d.facebook || '', telefono: d.telefono || '', correo: d.correo || '', yape_numero: d.yape_numero || '', yape_titular: d.yape_titular || '' });
    } catch (e) { console.error(e); }
  }, []);

  const cargarVideos = useCallback(async () => {
    try { setVideos(await api('/api/videos_inicio')); setFalloVideos(''); } catch (e) { setFalloVideos(e.message); }
  }, []);

  const cargarAforo = useCallback(async () => {
    try {
      const a = await api('/api/aforo');
      if (!aforoSucio.current) setAforo({ activo: !!a.activo, maximo: String(a.maximo ?? ''), minutos: String(a.minutos ?? '') });
      setAforoAhora(a.ahora && a.ahora.activo
        ? `Ahora: ${a.ahora.personas} persona(s) · ${a.ahora.nivel} (${a.ahora.porcentaje}% de la capacidad).`
        : 'Oculto en la web.');
    } catch (e) { setAforoAhora('No se pudo cargar el aforo.'); }
  }, []);

  useEffect(() => { cargarConfig(); cargarLogos(); cargarVideos(); cargarAforo(); }, [cargarConfig, cargarLogos, cargarVideos, cargarAforo]);
  useTiempoReal(['logo', 'contacto', 'portada', 'aforo'], (areas) => {
    if (areas.includes('logo')) cargarLogos();
    if (areas.includes('contacto')) cargarConfig();
    if (areas.includes('portada')) cargarVideos();
    if (areas.includes('aforo')) cargarAforo();
  });

  // ---------- Logos ----------
  function elegirLogo(ev) {
    const archivo = ev.target.files[0];
    if (!archivo) return;
    const lector = new FileReader();
    lector.onload = (e) => setLogoNuevo(e.target.result);
    lector.readAsDataURL(archivo);
  }

  async function subirLogo() {
    if (!logoNuevo) return toast('Selecciona un archivo primero', 'error');
    try {
      const d = await api('/api/logos/upload', { metodo: 'POST', cuerpo: { logo_base64: logoNuevo } });
      if (!d.success) return toast(d.error || 'Error subiendo', 'error');
      toast('Logo subido a la galería');
      if (archivoLogo.current) archivoLogo.current.value = '';
      setLogoNuevo(null);
      cargarLogos();
    } catch (e) { toast(e.estado ? e.message : 'Error de conexión', 'error'); }
  }

  async function eliminarLogo(archivo) {
    const r = await Swal.fire({
      title: '¿Eliminar este logo?', text: 'Dejará de estar en tu galería. Si es el logo activo, el sistema lo sigue usando hasta que elijas otro.', icon: 'warning', showCancelButton: true,
      confirmButtonColor: '#d33', cancelButtonColor: '#6c757d', confirmButtonText: 'Sí, eliminar', cancelButtonText: 'Cancelar'
    });
    if (!r.isConfirmed) return;
    try {
      const d = await api('/api/logos/' + archivo, { metodo: 'DELETE' });
      if (!d.success) return toast(d.error || 'Error', 'error');
      toast('Logo eliminado de la galería');
      cargarLogos();
    } catch (e) { toast(mensajeDe(e), 'error'); }
  }

  async function usarLogo(archivo) {
    try {
      const d = await api('/api/logos/set_active', { metodo: 'POST', cuerpo: { filename: archivo } });
      if (!d.success) return toast(d.error || 'Error', 'error');
      toast('Logotipo activo actualizado!');
      // Al instante: marca el nuevo como "En uso" y la vista previa lo muestra (versión nueva, no el guardado)
      const v = Date.now();
      setLogos(l => (l && l.logos ? { ...l, activo: archivo, version: v } : l));
      // Refrescar el logo del menú y el ícono de la pestaña
      document.querySelectorAll('.logo-sidebar').forEach(img => { img.src = '/img/logo.png?v=' + v; });
      document.querySelectorAll('link[rel="icon"]').forEach(l => { l.href = '/img/logo-icono.png?v=' + v; });
    } catch (e) { toast(mensajeDe(e), 'error'); }
  }

  // ---------- Enlaces y contacto ----------
  const ponerConfig = (campo) => (valor) => { configSucia.current = true; setConfig(c => ({ ...c, [campo]: valor })); };

  async function guardarConfig(ev) {
    ev.preventDefault();
    const cuerpo = {
      whatsapp: config.whatsapp || '', instagram: config.instagram || '', tiktok: config.tiktok || '', facebook: config.facebook || '',
      telefono: (config.telefono || '').trim().slice(0, 20), correo: (config.correo || '').trim().slice(0, 150),
      yape_numero: (config.yape_numero || '').replace(/\D/g, '').slice(0, 9), yape_titular: (config.yape_titular || '').trim().slice(0, 80)
    };
    try {
      const d = await api('/api/config_web', { metodo: 'POST', cuerpo });
      if (!d.success) return toast(d.error || 'Error', 'error');
      configSucia.current = false;
      toast('Contacto y redes guardados');
    } catch (e) { toast(mensajeDe(e), 'error'); }
  }

  // ---------- Aforo ----------
  const ponerAforo = (campo) => (valor) => { aforoSucio.current = true; setAforo(a => ({ ...a, [campo]: valor })); };

  async function guardarAforo() {
    try {
      await api('/api/aforo', { metodo: 'PUT', cuerpo: { activo: aforo.activo, maximo: aforo.maximo, minutos: aforo.minutos } });
      aforoSucio.current = false;
      toast('Aforo guardado: la web se actualiza sola');
      cargarAforo();
    } catch (e) {
      if (e.estado) advertencia('Revisa los datos', e.message);
      else toast('Error de conexión', 'error');
    }
  }

  // ---------- Videos del inicio ----------
  // Los marcados se reproducen en el inicio, en el orden de la lista; sin ninguno se ve la foto de portada.
  async function elegirVideos(video) {
    const archivos = videos.filter(v => (v.archivo === video.archivo ? !v.activo : v.activo)).map(v => v.archivo);
    try {
      await api('/api/videos_inicio/activos', { metodo: 'PUT', cuerpo: { archivos } });
      toast(archivos.length ? `Inicio con ${archivos.length} video(s)` : 'Inicio sin video: se muestra la foto');
    } catch (e) { toast(e.message || 'No se pudo guardar', 'error'); }
    cargarVideos();
  }

  async function eliminarVideo(archivo) {
    const r = await Swal.fire({ icon: 'warning', title: 'Eliminar video', text: 'Se borrará el archivo y dejará de verse en la página web.', showCancelButton: true, confirmButtonColor: '#d33', confirmButtonText: 'Eliminar', cancelButtonText: 'Cancelar' });
    if (!r.isConfirmed) return;
    try {
      await api('/api/videos_inicio/' + encodeURIComponent(archivo), { metodo: 'DELETE' });
      toast('Video eliminado');
      cargarVideos();
    } catch (e) { toast(e.message || 'No se pudo eliminar', 'error'); }
  }

  // Se envía el archivo tal cual (sin base64) mostrando el avance de la subida
  function subirVideo() {
    const input = archivoVideo.current;
    const archivo = input && input.files[0];
    if (!archivo) return toast('Elige un video primero', 'warning');
    if (!/^video\/(mp4|webm)$/.test(archivo.type)) return toast('El video debe ser MP4 o WEBM', 'warning');
    if (archivo.size > 40 * 1024 * 1024) return toast('El video pesa más de 40 MB', 'warning');
    setProgreso(0);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/videos_inicio');
    xhr.setRequestHeader('Content-Type', archivo.type);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) setProgreso(Math.round(e.loaded / e.total * 100)); };
    xhr.onloadend = () => {
      setProgreso(null);
      let d = {};
      try { d = JSON.parse(xhr.responseText); } catch (e) { /* sin cuerpo */ }
      if (xhr.status >= 200 && xhr.status < 300) {
        input.value = '';
        toast('Video subido. Márcalo para mostrarlo en el inicio.');
        cargarVideos();
      } else {
        toast(d.error || 'No se pudo subir el video', 'error');
      }
    };
    xhr.send(archivo);
  }

  // Versión del logo activo (cambia al elegir otro): la vista previa pide la imagen nueva y no la guardada
  const version = logos && logos.version ? logos.version : 0;
  const enlacesPrevia = [['fab fa-whatsapp', config.whatsapp ? 'WhatsApp' : ''], ['fab fa-instagram', config.instagram ? 'Instagram' : ''], ['fas fa-phone', config.telefono], ['fas fa-envelope', config.correo]].filter(x => x[1]);
  const activos = (videos || []).filter(v => v.activo);

  return (
    <Pagina titulo="Inicio y contacto" icono="fa-store" sesion={sesion} ir={ir}>
      <div className="gf-web">
        <div className="gf-web-izq">
          {/* ---------- Logo ---------- */}
          <div className="gf-web-tarjeta gap-3">
            <div className="d-flex align-items-center gap-2 flex-wrap">
              <div className="flex-grow-1">
                <span className="gf-web-titulo d-block">Logo</span>
                <span className="gf-web-ayuda">El que elijas se usa en el sistema, la página web y los correos.</span>
              </div>
              <label className="gf-web-boton-suave mb-0" style={{ cursor: 'pointer' }}>
                <i className="fas fa-cloud-upload-alt"></i>Subir otro
                <input type="file" className="d-none" id="inputLogo" ref={archivoLogo} accept="image/*" onChange={elegirLogo} />
              </label>
            </div>
            {logoNuevo ? (
              <div className="d-flex align-items-center gap-3 p-2 rounded-4" style={{ background: '#FDF0F5' }}>
                <img src={logoNuevo} alt="" style={{ height: 48, maxWidth: 120, objectFit: 'contain' }} />
                <span className="small flex-grow-1">¿Agregar este logo a la galería?</span>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setLogoNuevo(null); if (archivoLogo.current) archivoLogo.current.value = ''; }}>Cancelar</button>
                <button type="button" className="btn btn-gym btn-sm fw-bold" onClick={subirLogo}>Subir a la galería</button>
              </div>
            ) : null}
            <div id="galeriaLogos" className="gt-logos">
              {logos === null ? <div className="text-secondary small">Cargando galería...</div>
                : logos === 'error' || !logos || !Array.isArray(logos.logos) ? <div className="text-danger small">Error cargando galería.</div>
                  : !logos.logos.length ? <div className="text-secondary small">Aún no hay logos en la galería. Sube el primero con "Subir otro".</div>
                    : logos.logos.map(f => {
                      const enUso = f === logos.activo;
                      return (
                        <div className={`gt-logo${enUso ? ' en-uso' : ''}`} key={f}>
                          {enUso ? <span className="gt-logo-uso"><i className="fas fa-check-circle me-1"></i>En uso</span> : null}
                          <div className="gt-logo-img"><img src={`/img/logos/${f}`} alt="" /></div>
                          <AccionesFila
                            acciones={[enUso
                              ? { texto: 'En uso', icono: 'fa-check', clase: 'btn-success', deshabilitado: true, titulo: 'Este es el logo que se ve ahora en el sistema, la web y los correos', onClick: () => {} }
                              : { texto: 'Usar', icono: 'fa-check', onClick: () => usarLogo(String(f)) }]}
                            menu={[{ texto: 'Eliminar', icono: 'fa-trash', peligro: true, onClick: () => eliminarLogo(String(f)) }]} />
                        </div>
                      );
                    })}
            </div>
          </div>

          {/* ---------- Contacto y redes ---------- */}
          <form id="formConfigWeb" className="gf-web-tarjeta gap-3" onSubmit={guardarConfig}>
            <div>
              <span className="gf-web-titulo d-block">Contacto y redes</span>
              <span className="gf-web-ayuda">Escribe el enlace completo (con https://). Si lo dejas vacío, ese botón no aparece en la web.</span>
            </div>
            <div className="row g-2">
              <Campo clase="col-md-6" id="contactoTelefono" tipo="tel" solo="telefono" maxLength={20} placeholder="+51 987 654 321" valor={config.telefono} alCambiar={ponerConfig('telefono')}
                etiqueta={<><i className="fas fa-phone gt-ico"></i>Teléfono (pie de la web)</>} />
              <Campo clase="col-md-6" id="contactoCorreo" tipo="email" validar="correo" placeholder="hola@girlfit.com" valor={config.correo} alCambiar={ponerConfig('correo')}
                etiqueta={<><i className="fas fa-envelope gt-ico"></i>Correo (pie de la web)</>} />
              <Campo clase="col-md-6" id="linkWhatsApp" tipo="url" placeholder="https://wa.me/51987654321" valor={config.whatsapp} alCambiar={ponerConfig('whatsapp')}
                etiqueta={<><i className="fab fa-whatsapp gt-ico"></i>WhatsApp</>} />
              <Campo clase="col-md-6" id="linkInstagram" tipo="url" placeholder="https://instagram.com/girlfit" valor={config.instagram} alCambiar={ponerConfig('instagram')}
                etiqueta={<><i className="fab fa-instagram gt-ico"></i>Instagram</>} />
              <Campo clase="col-md-6" id="linkFacebook" tipo="url" placeholder="https://facebook.com/girlfit" valor={config.facebook} alCambiar={ponerConfig('facebook')}
                etiqueta={<><i className="fab fa-facebook gt-ico"></i>Facebook</>} />
              <Campo clase="col-md-6" id="linkTiktok" tipo="url" placeholder="https://tiktok.com/@girlfit" valor={config.tiktok} alCambiar={ponerConfig('tiktok')}
                etiqueta={<><i className="fab fa-tiktok gt-ico"></i>TikTok</>} />
            </div>
            <div className="gt-yape">
              <span className="fw-bold small d-block mb-2"><i className="fas fa-mobile-alt gt-ico"></i>Yape del gimnasio <span className="text-muted fw-normal">(para los pagos con Yape de la web y la app)</span></span>
              <div className="row g-2">
                <Campo clase="col-md-5" id="yapeNumero" tipo="tel" solo="digitos" maxLength={9} placeholder="987654321" valor={config.yape_numero} alCambiar={ponerConfig('yape_numero')} etiqueta="Número" />
                <Campo clase="col-md-7" id="yapeTitular" maxLength={80} placeholder="Nombre que sale en Yape" valor={config.yape_titular} alCambiar={ponerConfig('yape_titular')} etiqueta="Titular" />
              </div>
            </div>
            <div className="text-end">
              <button type="submit" className="btn btn-gym fw-bold px-4">Guardar contacto y redes</button>
            </div>
          </form>

          {/* ---------- Aforo ---------- */}
          <div className="gf-web-tarjeta gap-3">
            <div className="d-flex align-items-center gap-2">
              <div className="flex-grow-1">
                <span className="gf-web-titulo d-block">Aforo en vivo</span>
                <span className="gf-web-ayuda">Muestra en la web cuántas personas hay ahora (solo el número, sin nombres). Se actualiza solo con los ingresos.</span>
              </div>
              <Interruptor activo={aforo.activo} alCambiar={ponerAforo('activo')} etiqueta="Mostrar el aforo en la web" />
            </div>
            <div className="row g-2 align-items-end">
              <div className="col-sm-4"><label className="form-label" htmlFor="aforoMaximo">Capacidad máxima</label><input type="number" className="form-control" id="aforoMaximo" min="1" max="2000" placeholder="Ej.: 40" value={aforo.maximo} onChange={e => ponerAforo('maximo')(e.target.value)} /></div>
              <div className="col-sm-4"><label className="form-label" htmlFor="aforoMinutos">Duración de una visita (min)</label><input type="number" className="form-control" id="aforoMinutos" min="15" max="300" placeholder="Ej.: 90" value={aforo.minutos} onChange={e => ponerAforo('minutos')(e.target.value)} /></div>
              <div className="col-sm-4"><button className="btn btn-gym fw-bold w-100" type="button" id="btnGuardarAforo" onClick={guardarAforo}>Guardar aforo</button></div>
            </div>
            <p className="small text-muted mb-0" id="aforoAhora">{aforoAhora}</p>
          </div>

          {/* ---------- Videos del inicio ---------- */}
          <div className="gf-web-tarjeta gap-3">
            <div className="d-flex align-items-center gap-2 flex-wrap">
              <div className="flex-grow-1">
                <span className="gf-web-titulo d-block">Videos del inicio</span>
                <span className="gf-web-ayuda">MP4 o WEBM de hasta 40 MB. Se reproducen sin sonido, en orden; sin ninguno se ve la foto de portada.</span>
              </div>
              <label className={`gf-web-boton-suave mb-0${progreso !== null ? ' disabled' : ''}`} style={{ cursor: 'pointer' }}>
                <i className="fas fa-video"></i>{progreso !== null ? `Subiendo… ${progreso}%` : 'Subir video'}
                <input type="file" className="d-none" id="inputVideo" ref={archivoVideo} accept="video/mp4,video/webm" disabled={progreso !== null} onChange={subirVideo} />
              </label>
            </div>
            <div className={`progress${progreso === null ? ' d-none' : ''}`} id="progresoVideo" style={{ height: 6 }}>
              <div className="progress-bar" style={{ width: `${progreso || 0}%`, background: 'var(--gf-pink)' }}></div>
            </div>
            <div id="galeriaVideos" className="d-flex flex-column gap-2">
              {falloVideos ? <div className="text-danger small">{falloVideos}</div>
                : videos === null ? <div className="text-secondary small">Cargando videos...</div>
                  : !videos.length ? <div className="text-secondary small">Aún no hay videos. En el inicio se muestra la foto de portada.</div>
                    : videos.map(v => (
                      <div className={`gt-video${v.activo ? '' : ' oculto'}`} key={v.archivo}>
                        <video src={v.url} muted preload="metadata" playsInline
                          onMouseEnter={e => e.currentTarget.play().catch(() => {})}
                          onMouseLeave={e => { e.currentTarget.pause(); e.currentTarget.currentTime = 0; }}></video>
                        <div className="flex-grow-1" style={{ minWidth: 0 }}>
                          <span className="d-block fw-bold small text-truncate">{v.activo ? 'Se muestra en el inicio' : 'No se muestra'}</span>
                          <small className="text-muted">{v.mb} MB</small>
                        </div>
                        <Interruptor activo={!!v.activo} alCambiar={() => elegirVideos(v)} etiqueta="Mostrar en el inicio" />
                        <AccionesFila menu={[{ texto: 'Eliminar', icono: 'fa-trash', peligro: true, onClick: () => eliminarVideo(v.archivo) }]} />
                      </div>
                    ))}
            </div>
          </div>
        </div>

        <VistaPrevia versionLogo={version}>
          {() => (
            <>
              <div className="gt-previa-inicio">
                {activos.length ? <video src={activos[0].url} muted autoPlay loop playsInline></video> : null}
                <img src={`/img/logo.png?v=${version}`} alt={marca()} className="gt-previa-logo" />
                {aforo.activo ? <span className="gt-previa-aforo"><span></span>{aforoAhora.startsWith('Ahora:') ? aforoAhora.replace('Ahora: ', '').replace(/ \(.*$/, '') : 'Aforo en vivo'}</span> : null}
              </div>
              <div className="gt-previa-pie">
                <b>Contáctanos</b>
                {enlacesPrevia.length ? enlacesPrevia.map(([ico, t]) => <span key={ico}><i className={ico}></i>{t}</span>) : <span className="opacity-75">Sin datos de contacto</span>}
              </div>
            </>
          )}
        </VistaPrevia>
      </div>
    </Pagina>
  );
}
