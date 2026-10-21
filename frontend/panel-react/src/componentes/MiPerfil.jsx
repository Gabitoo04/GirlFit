// Mi perfil (menú de la foto, arriba a la derecha): foto del avatar, mis datos de contacto, cambiar mi contraseña
// y mis horas trabajadas. El turno se marca a mano desde el mismo menú (el personal ya no usa la cámara).
import { useCallback, useEffect, useRef, useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import { Campo } from './Campos.jsx';
import { api, fecha } from '../nucleo/api';
import { toast } from '../nucleo/avisos';
import { useTiempoReal } from '../nucleo/tiempoReal';

const horas = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);
const iniciales = (n) => String(n || '').trim().split(/\s+/).slice(0, 2).map(p => p[0] || '').join('').toUpperCase() || '?';
export const urlFoto = (d) => (d && d.tiene_foto ? `/api/mi-perfil/foto/${d.id}?v=${d.foto_version}` : null);

// La imagen se achica en el navegador antes de subirla (el servidor la deja en 400×400)
function aDataURL(fuente, ancho, alto) {
  const lado = Math.min(1024, Math.max(ancho, alto));
  const escala = lado / Math.max(ancho, alto);
  const c = document.createElement('canvas');
  c.width = Math.round(ancho * escala); c.height = Math.round(alto * escala);
  c.getContext('2d').drawImage(fuente, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.9);
}
function leerArchivo(archivo) {
  return new Promise((ok, mal) => {
    if (!/^image\/(jpeg|png|webp)$/.test(archivo.type)) return mal(new Error('Sube una imagen JPG, PNG o WEBP.'));
    if (archivo.size > 15 * 1024 * 1024) return mal(new Error('La imagen es muy pesada (máximo 15 MB).'));
    const url = URL.createObjectURL(archivo);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); ok(aDataURL(img, img.naturalWidth, img.naturalHeight)); };
    img.onerror = () => { URL.revokeObjectURL(url); mal(new Error('No se pudo leer la imagen.')); };
    img.src = url;
    return undefined;
  });
}

// ---------- Foto ----------
function PestanaFoto({ datos, alGuardar }) {
  const video = useRef(null);
  const flujo = useRef(null);
  const [camara, setCamara] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  const apagar = () => { if (flujo.current) flujo.current.getTracks().forEach(t => t.stop()); flujo.current = null; setCamara(false); };
  useEffect(() => () => { if (flujo.current) flujo.current.getTracks().forEach(t => t.stop()); }, []);

  async function enviar(fn) {
    setOcupado(true);
    try { alGuardar(await fn()); } catch (e) { toast(e.message, 'error'); }
    setOcupado(false);
  }
  async function abrirCamara() {
    let id = null;
    try { id = localStorage.getItem('gf_camara'); } catch (e) { id = null; } // la misma que eligió en el escaneo facial
    const medida = { width: { ideal: 1280 }, height: { ideal: 720 } };
    try {
      try { flujo.current = await navigator.mediaDevices.getUserMedia({ video: id ? { ...medida, deviceId: { exact: id } } : { ...medida, facingMode: 'user' } }); }
      catch (e) { flujo.current = await navigator.mediaDevices.getUserMedia({ video: { ...medida, facingMode: 'user' } }); }
      setCamara(true);
      requestAnimationFrame(() => { if (video.current) video.current.srcObject = flujo.current; });
    } catch (e) { toast('No se pudo abrir la cámara: ' + e.message, 'error'); }
  }
  function capturar() {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const imagen = aDataURL(v, v.videoWidth, v.videoHeight);
    apagar();
    enviar(() => api('/api/mi-perfil/foto', { metodo: 'PUT', cuerpo: { imagen } }));
  }

  return (
    <div className={`text-center${ocupado ? ' mp-cargando' : ''}`}>
      {camara ? (
        <div className="mp-camara">
          <video ref={video} autoPlay muted playsInline></video>
          <div className="mp-botones">
            <button type="button" className="btn btn-sm btn-gym" onClick={capturar}><i className="fas fa-camera me-1"></i>Tomar foto</button>
            <button type="button" className="btn btn-sm btn-outline-secondary" onClick={apagar}>Cancelar</button>
          </div>
        </div>
      ) : (
        <div className="mp-botones">
          <label className="btn btn-sm btn-gym mb-0"><i className="fas fa-upload me-1"></i>Subir foto
            <input type="file" id="mp-archivo" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => {
              const archivo = e.target.files[0];
              e.target.value = '';
              if (archivo) enviar(async () => api('/api/mi-perfil/foto', { metodo: 'PUT', cuerpo: { imagen: await leerArchivo(archivo) } }));
            }} />
          </label>
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={abrirCamara}><i className="fas fa-camera me-1"></i>Usar la cámara</button>
          {datos.tiene_foto ? <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => enviar(() => api('/api/mi-perfil/foto', { metodo: 'DELETE' }))}><i className="fas fa-trash me-1"></i>Quitar</button> : null}
        </div>
      )}
      <p className="small text-muted mt-3 mb-0">Tu foto se ve en el menú de arriba y en la lista del personal. No se usa para marcar asistencia ni para iniciar sesión.</p>
    </div>
  );
}

// ---------- Mis datos ----------
function PestanaDatos({ datos, alGuardar }) {
  const [correo, setCorreo] = useState(datos.correo || '');
  const [celular, setCelular] = useState(datos.celular || '');
  const [ocupado, setOcupado] = useState(false);
  async function guardar(ev) {
    ev.preventDefault();
    setOcupado(true);
    try {
      alGuardar(await api('/api/mi-perfil/contacto', { metodo: 'PUT', cuerpo: { correo, celular } }));
      toast('Datos guardados');
    } catch (e) { toast(e.message, 'error'); }
    setOcupado(false);
  }
  return (
    <form onSubmit={guardar} className="text-start">
      <div className="row g-2 mb-2 small text-muted">
        <div className="col-6">Nombre<div className="fw-semibold text-body">{datos.nombre}</div></div>
        <div className="col-6">DNI<div className="fw-semibold text-body">{datos.dni || '-'}</div></div>
      </div>
      <Campo etiqueta="Correo (con este entras al sistema)" tipo="email" valor={correo} alCambiar={setCorreo} validar="correo" obligatorio id="mp-correo" />
      <Campo etiqueta="Celular" tipo="tel" valor={celular} alCambiar={setCelular} validar="celular" placeholder="9XXXXXXXX" id="mp-celular" />
      <small className="text-muted d-block mb-3">Tu nombre y DNI los cambia el administrador en Usuarios.</small>
      <button type="submit" className="btn btn-gym fw-bold w-100" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar mis datos'}</button>
    </form>
  );
}

// ---------- Contraseña ----------
function PestanaClave() {
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [repite, setRepite] = useState('');
  const [ver, setVer] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const fuerte = nueva.length >= 8 && /[A-Za-z]/.test(nueva) && /[0-9]/.test(nueva);
  async function guardar(ev) {
    ev.preventDefault();
    if (nueva !== repite) return toast('Las contraseñas nuevas no coinciden.', 'error');
    setOcupado(true);
    try {
      await api('/api/mi-perfil/clave', { metodo: 'PUT', cuerpo: { actual, nueva } });
      setActual(''); setNueva(''); setRepite('');
      toast('Contraseña cambiada');
    } catch (e) { toast(e.message, 'error'); }
    setOcupado(false);
    return undefined;
  }
  const tipo = ver ? 'text' : 'password';
  return (
    <form onSubmit={guardar} className="text-start">
      <Campo etiqueta="Contraseña actual" tipo={tipo} valor={actual} alCambiar={setActual} obligatorio autoComplete="current-password" id="mp-actual" />
      <Campo etiqueta="Nueva contraseña" tipo={tipo} valor={nueva} alCambiar={setNueva} obligatorio autoComplete="new-password" id="mp-nueva" maxLength={72} />
      <small className={`d-block mb-2 ${!nueva ? 'text-muted' : fuerte ? 'text-success' : 'text-danger'}`}>
        <i className={`fas ${fuerte ? 'fa-check-circle' : 'fa-info-circle'} me-1`}></i>Al menos 8 caracteres, con letras y números.
      </small>
      <Campo etiqueta="Repite la nueva contraseña" tipo={tipo} valor={repite} alCambiar={setRepite} obligatorio autoComplete="new-password" id="mp-repite" />
      {repite && repite !== nueva ? <small className="text-danger d-block mb-2">No coincide con la nueva contraseña.</small> : null}
      <div className="form-check mb-3">
        <input className="form-check-input" type="checkbox" id="mp-ver" checked={ver} onChange={(e) => setVer(e.target.checked)} />
        <label className="form-check-label small" htmlFor="mp-ver">Mostrar contraseñas</label>
      </div>
      <button type="submit" className="btn btn-gym fw-bold w-100" disabled={ocupado || !fuerte || nueva !== repite}>{ocupado ? 'Guardando…' : 'Cambiar contraseña'}</button>
    </form>
  );
}

// ---------- Mis horas ----------
function PestanaHoras() {
  const [h, setH] = useState(null);
  const [falla, setFalla] = useState('');
  const cargar = useCallback(() => api('/api/mi-perfil/horas').then(d => { setH(d); setFalla(''); }).catch(e => setFalla(e.message)), []);
  useEffect(() => { cargar(); }, [cargar]);
  useTiempoReal(['personal'], cargar); // al iniciar o terminar el turno, o si el Admin corrige un registro
  if (falla) return <div className="alert alert-danger small">{falla}</div>;
  if (!h) return <div className="text-center py-3"><div className="spinner-border spinner-border-sm text-secondary"></div></div>;
  return (
    <div className="text-start">
      <div className="row g-2 text-center mb-3">
        {[['Hoy', h.hoy], ['Últimos 7 días', h.semana], ['Este mes', h.mes]].map(([t, m]) => (
          <div key={t} className="col-4"><div className="mp-horas"><small>{t}</small><strong>{horas(m)}</strong></div></div>
        ))}
      </div>
      <div className="small text-muted mb-1">Mis turnos de este mes ({h.dias_mes} día{h.dias_mes === 1 ? '' : 's'}):</div>
      {h.turnos.length ? (
        <div className="mp-turnos">
          <table className="table table-sm align-middle mb-0">
            <thead><tr><th>Fecha</th><th>Entrada</th><th>Salida</th><th className="text-end">Horas</th></tr></thead>
            <tbody>
              {h.turnos.map((t, i) => (
                <tr key={i}>
                  <td>{fecha(t.fecha)}</td><td>{t.entrada}</td>
                  <td>{t.abierto ? <span className="badge text-bg-success">En turno</span> : t.salida}</td>
                  <td className="text-end">{horas(t.minutos)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="small text-muted mb-0">Aún no tienes turnos este mes.</p>}
      <p className="small text-muted mt-2 mb-0">Si falta o está mal un registro, pídele al administrador que lo corrija.</p>
    </div>
  );
}

const PESTANAS = [['foto', 'fa-image', 'Foto'], ['datos', 'fa-id-card', 'Mis datos'], ['clave', 'fa-key', 'Contraseña'], ['horas', 'fa-clock', 'Mis horas']];

export default function MiPerfil({ abierto, alCerrar, alCambiarFoto }) {
  const [datos, setDatos] = useState(null);
  const [pestana, setPestana] = useState('foto');
  useEffect(() => {
    if (!abierto) return;
    setPestana('foto');
    api('/api/mi-perfil').then(setDatos).catch(e => { toast(e.message, 'error'); alCerrar(); });
  }, [abierto, alCerrar]);
  const guardar = (d) => { setDatos(d); alCambiarFoto(urlFoto(d)); };
  const foto = urlFoto(datos);
  return (
    <Modal show={abierto} onHide={alCerrar} centered dialogClassName="mp-ventana">
      <Modal.Header closeButton><Modal.Title className="fw-bold fs-5">Mi perfil</Modal.Title></Modal.Header>
      <Modal.Body>
        {!datos ? <div className="text-center py-4"><div className="spinner-border text-secondary"></div></div> : (
          <>
            <div className="text-center mb-3">
              <div className="mp-foto mx-auto">{foto ? <img src={foto} alt="Tu foto de perfil" /> : <span>{iniciales(datos.nombre)}</span>}</div>
              <div className="mp-nombre">{datos.nombre}</div>
              <div className="mp-sub">{datos.perfil} · {datos.correo}</div>
            </div>
            <ul className="nav nav-tabs nav-fill mb-3 small" role="tablist">
              {PESTANAS.map(([id, icono, texto]) => (
                <li key={id} className="nav-item" role="presentation">
                  <button type="button" role="tab" aria-selected={pestana === id} className={`nav-link${pestana === id ? ' active' : ''}`} onClick={() => setPestana(id)}>
                    <i className={`fas ${icono} me-1`}></i>{texto}
                  </button>
                </li>
              ))}
            </ul>
            {pestana === 'foto' ? <PestanaFoto datos={datos} alGuardar={guardar} /> : null}
            {pestana === 'datos' ? <PestanaDatos datos={datos} alGuardar={setDatos} /> : null}
            {pestana === 'clave' ? <PestanaClave /> : null}
            {pestana === 'horas' ? <PestanaHoras /> : null}
          </>
        )}
      </Modal.Body>
    </Modal>
  );
}
