// =============================================
// GIRL FIT - Módulo Gestión de Tienda (página web)
// =============================================
// Migrado de frontend/panel/js/gestion_tienda.js. Mismas rutas, cuerpos y mensajes.
//   - Logo activo y galería de logos, enlaces y contacto, aforo en vivo y videos del inicio.
//   - Tiempo real: si otra persona cambia logos, contacto, videos o el aforo, se actualiza solo
//     (lo que se está escribiendo sin guardar no se pisa).
import { useCallback, useEffect, useRef, useState } from 'react';
import Pagina from '../componentes/Pagina.jsx';
import { Campo } from '../componentes/Campos.jsx';
import { api } from '../nucleo/api';
import { advertencia, escaparHTML, Swal, toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';

const CONFIG_VACIA = { whatsapp: '', instagram: '', tiktok: '', facebook: '', telefono: '', correo: '' };
const MARCO = { borderRadius: 10 };
// Mensaje del servidor, o "Error de conexión" si no hubo respuesta
const mensajeDe = (e) => (e.estado ? e.message : 'Error de conexión');

export default function GestionTienda({ sesion, ir }) {
  // ----- Logos -----
  const [logos, setLogos] = useState(null); // null = cargando, 'error' = falló
  const [logoNuevo, setLogoNuevo] = useState(null); // data URL del archivo elegido
  const archivoLogo = useRef(null);
  // ----- Enlaces y contacto -----
  const [config, setConfig] = useState(CONFIG_VACIA);
  const configSucia = useRef(false);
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
      if (d) setConfig({ whatsapp: d.whatsapp || '', instagram: d.instagram || '', tiktok: d.tiktok || '', facebook: d.facebook || '', telefono: d.telefono || '', correo: d.correo || '' });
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
      title: 'Confirmación', text: '¿Estás seguro de que quieres eliminar este logo de la galería?', icon: 'warning', showCancelButton: true,
      confirmButtonColor: 'var(--gf-pink)', cancelButtonColor: '#6c757d', confirmButtonText: 'Sí, continuar', cancelButtonText: 'Cancelar'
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
      // Refrescar el logo del menú y el ícono de la pestaña
      document.querySelectorAll('.logo-sidebar').forEach(img => { img.src = '/img/logo.png?v=' + Date.now(); });
      document.querySelectorAll('link[rel="icon"]').forEach(l => { l.href = '/img/logo.png?v=' + Date.now(); });
    } catch (e) { toast(mensajeDe(e), 'error'); }
  }

  // ---------- Enlaces y contacto ----------
  const ponerConfig = (campo) => (valor) => { configSucia.current = true; setConfig(c => ({ ...c, [campo]: valor })); };

  async function guardarConfig(ev) {
    ev.preventDefault();
    const cuerpo = {
      whatsapp: config.whatsapp || '', instagram: config.instagram || '', tiktok: config.tiktok || '', facebook: config.facebook || '',
      telefono: (config.telefono || '').trim().slice(0, 20), correo: (config.correo || '').trim().slice(0, 150)
    };
    try {
      const d = await api('/api/config_web', { metodo: 'POST', cuerpo });
      if (!d.success) return toast(d.error || 'Error', 'error');
      configSucia.current = false;
      toast('Redes sociales guardadas');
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

  return (
    <Pagina titulo="Gestión de Tienda (Página Web)" icono="fa-store text-gf-pink" sesion={sesion} ir={ir}>
      <div className="table-container border-0 mb-4 p-3" style={MARCO}>
        <div className="card-body">
          <form id="formConfigWeb" onSubmit={guardarConfig}>
            <h5 className="fw-bold mb-3 text-gf-pink"><i className="fas fa-images me-2"></i> Logo Principal y Galería</h5>
            <p className="text-secondary mb-4">Sube un nuevo logo o selecciona uno guardado en tu galería para que sea el logotipo activo del <b>sistema</b>, la <b>página web</b> y los <b>correos</b>. El cambio se ve al instante en la web abierta, sin recargar. Ideal para logos de temporada (por ejemplo, navideño): al terminar la fecha, vuelve a elegir el de siempre. Usa PNG con fondo transparente; los bordes vacíos se recortan solos para la web.</p>

            <div className="row mb-4">
              <div className="col-md-12">
                <div className="d-flex align-items-center mb-3">
                  <input type="file" className="form-control me-2" id="inputLogo" ref={archivoLogo} accept="image/*" onChange={elegirLogo} />
                  <button className="btn btn-gym text-white text-nowrap fw-bold px-4" type="button" onClick={subirLogo}>Subir a Galería</button>
                </div>
              </div>
            </div>

            <div className="row mb-2">
              <div className="col-12">
                <h6 className="text-dark mb-3">Tus Logos Guardados:</h6>
                <div id="galeriaLogos" className="d-flex flex-wrap gap-3">
                  {logos === null ? <div className="text-secondary">Cargando galería...</div>
                    : logos === 'error' || !Array.isArray(logos) ? <div className="text-danger">Error cargando galería.</div>
                      : !logos.length ? <div className="text-secondary">No hay logos en la galería.</div>
                        : logos.map(f => (
                          <div className="card border p-2 text-center" style={{ width: 150, position: 'relative' }} key={f}>
                            <button type="button" className="btn btn-sm btn-danger position-absolute top-0 end-0 m-1" style={{ zIndex: 10 }} onClick={() => eliminarLogo(String(f))}><i className="fas fa-trash"></i></button>
                            <img src={`/img/logos/${f}`} className="img-fluid rounded mb-2" alt="" style={{ maxHeight: 80, objectFit: 'contain' }} />
                            <button type="button" className="btn btn-sm btn-outline-primary w-100 mt-auto" onClick={() => usarLogo(String(f))}>Usar como activo</button>
                          </div>
                        ))}
                </div>
              </div>
            </div>
            <hr className="border-secondary my-4" />
            <h5 className="fw-bold text-gf-pink mb-3"><i className="fas fa-share-alt me-2"></i> Enlaces y Redes Sociales</h5>
            <p className="text-secondary mb-4">Coloca el link completo (con https://). Si lo dejas vacío, el botón en tu página web no hará nada.</p>
            <div className="row">
              <Campo clase="col-md-6 mb-3" id="contactoTelefono" tipo="tel" solo="telefono" maxLength={20} placeholder="+51 9XX XXX XXX" valor={config.telefono} alCambiar={ponerConfig('telefono')}
                etiqueta={<span className="fw-bold"><i className="fas fa-phone text-success me-2"></i> Teléfono de contacto (pie de la web)</span>} />
              <Campo clase="col-md-6 mb-3" id="contactoCorreo" tipo="email" validar="correo" placeholder="hola@girlfit.com" valor={config.correo} alCambiar={ponerConfig('correo')}
                etiqueta={<span className="fw-bold"><i className="fas fa-envelope text-danger me-2"></i> Correo de contacto (pie de la web)</span>} />
              <Campo clase="col-md-6 mb-3" id="linkWhatsApp" tipo="url" placeholder="https://wa.me/..." valor={config.whatsapp} alCambiar={ponerConfig('whatsapp')}
                etiqueta={<span className="fw-bold"><i className="fab fa-whatsapp text-success me-2"></i> Enlace WhatsApp</span>} />
              <Campo clase="col-md-6 mb-3" id="linkInstagram" tipo="url" placeholder="https://instagram.com/..." valor={config.instagram} alCambiar={ponerConfig('instagram')}
                etiqueta={<span className="fw-bold"><i className="fab fa-instagram text-warning me-2"></i> Enlace Instagram</span>} />
              <Campo clase="col-md-6 mb-3" id="linkTiktok" tipo="url" placeholder="https://tiktok.com/..." valor={config.tiktok} alCambiar={ponerConfig('tiktok')}
                etiqueta={<span className="fw-bold"><i className="fab fa-tiktok text-info me-2"></i> Enlace TikTok</span>} />
              <Campo clase="col-md-6 mb-3" id="linkFacebook" tipo="url" placeholder="https://facebook.com/..." valor={config.facebook} alCambiar={ponerConfig('facebook')}
                etiqueta={<span className="fw-bold"><i className="fab fa-facebook text-primary me-2"></i> Enlace Facebook</span>} />
            </div>
            <div className="text-end">
              <button type="submit" className="btn btn-gym text-white fw-bold px-4"><i className="fas fa-save me-2"></i>Guardar enlaces y contacto</button>
            </div>
          </form>
        </div>
      </div>

      <div className="table-container border-0 mb-4 p-3" style={MARCO}>
        <div className="card-body">
          <h5 className="fw-bold mb-2 text-gf-pink"><i className="fas fa-users me-2"></i> Aforo en la página web</h5>
          <p className="text-secondary mb-3">Muestra en el inicio y en Locales cuántas personas hay ahora en el gimnasio (solo el número, sin nombres). Se cuenta a quienes ingresaron en los últimos minutos indicados, porque no se registra la salida.</p>
          <div className="row g-3 align-items-end">
            <div className="col-md-3"><div className="form-check form-switch"><input className="form-check-input" type="checkbox" id="aforoActivo" checked={aforo.activo} onChange={e => ponerAforo('activo')(e.target.checked)} /><label className="form-check-label fw-bold" htmlFor="aforoActivo">Mostrar en la web</label></div></div>
            <div className="col-md-3"><label className="form-label small fw-bold mb-1" htmlFor="aforoMaximo">Capacidad máxima (personas)</label><input type="number" className="form-control" id="aforoMaximo" min="1" max="2000" value={aforo.maximo} onChange={e => ponerAforo('maximo')(e.target.value)} /></div>
            <div className="col-md-3"><label className="form-label small fw-bold mb-1" htmlFor="aforoMinutos">Duración de una visita (min)</label><input type="number" className="form-control" id="aforoMinutos" min="15" max="300" value={aforo.minutos} onChange={e => ponerAforo('minutos')(e.target.value)} /></div>
            <div className="col-md-3"><button className="btn btn-gym text-white fw-bold w-100" type="button" id="btnGuardarAforo" onClick={guardarAforo}><i className="fas fa-save me-2"></i>Guardar</button></div>
          </div>
          <p className="small text-muted mt-2 mb-0" id="aforoAhora">{aforoAhora}</p>
        </div>
      </div>

      <div className="table-container border-0 mb-4 p-3" style={MARCO}>
        <div className="card-body">
          <h5 className="fw-bold mb-2 text-gf-pink"><i className="fas fa-film me-2"></i> Video del inicio</h5>
          <p className="text-secondary mb-3">
            Si eliges uno o más videos, se reproducen (sin sonido, uno tras otro) en el recuadro principal del inicio, con un botón de pausa.
            Sin ninguno elegido se muestra la foto de portada (la primera foto de <b>Espacios</b>).
            Recomendado: video <b>horizontal</b>, de 10 a 30 segundos, sin marcas de agua. MP4 o WEBM, máximo 40 MB.
          </p>
          <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
            <input type="file" className="form-control" style={{ maxWidth: 420 }} id="inputVideo" ref={archivoVideo} accept="video/mp4,video/webm" />
            <button className="btn btn-gym text-white fw-bold px-4" type="button" id="btnSubirVideo" disabled={progreso !== null} onClick={subirVideo}><i className="fas fa-upload me-2"></i>Subir video</button>
          </div>
          <div className={`progress mb-3${progreso === null ? ' d-none' : ''}`} id="progresoVideo" style={{ height: 8, maxWidth: 560 }}>
            <div className="progress-bar" style={{ width: `${progreso || 0}%`, background: 'var(--gf-pink)' }}></div>
          </div>
          <div id="galeriaVideos" className="d-flex flex-wrap gap-3">
            {falloVideos ? <div className="text-danger">{falloVideos}</div>
              : videos === null ? <div className="text-secondary">Cargando videos...</div>
                : !videos.length ? <div className="text-secondary">Aún no hay videos. En el inicio se muestra la foto de portada.</div>
                  : videos.map(v => (
                    <div className="card shadow-sm" style={{ width: 220 }} key={v.archivo}>
                      <video src={v.url} muted preload="metadata" playsInline style={{ width: '100%', height: 124, objectFit: 'cover', background: '#000', borderRadius: '6px 6px 0 0' }}
                        onMouseEnter={e => e.currentTarget.play().catch(() => {})}
                        onMouseLeave={e => { e.currentTarget.pause(); e.currentTarget.currentTime = 0; }}></video>
                      <div className="card-body p-2">
                        <div className="form-check form-switch mb-1">
                          <input className="form-check-input" type="checkbox" id={`vid_${escaparHTML(v.archivo)}`} checked={!!v.activo} onChange={() => elegirVideos(v)} />
                          <label className="form-check-label small fw-bold" htmlFor={`vid_${escaparHTML(v.archivo)}`}>{v.activo ? 'Se muestra en el inicio' : 'Mostrar en el inicio'}</label>
                        </div>
                        <div className="d-flex justify-content-between align-items-center">
                          <small className="text-muted">{v.mb} MB</small>
                          <button type="button" className="btn btn-sm btn-outline-danger" title="Eliminar" onClick={() => eliminarVideo(v.archivo)}><i className="fas fa-trash"></i></button>
                        </div>
                      </div>
                    </div>
                  ))}
          </div>
        </div>
      </div>
    </Pagina>
  );
}
