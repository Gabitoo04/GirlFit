// =============================================
// GIRL FIT - Ingreso del personal y recuperación de contraseña
// =============================================
// Página aparte del panel (acceso.html): no tiene menú ni necesita sesión. El servidor la entrega en /login y en
// /recuperar; cuál de las dos se ve depende de la dirección.
// Diseño del prototipo de Claude Design: fondo crema, logo arriba y una tarjeta blanca de esquinas grandes. (El ingreso
// con PIN del prototipo quedó fuera por ahora: se entra con correo y contraseña.)
import { StrictMode, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './estilos/comun.css';
import './estilos/acceso.css';
import '@fontsource/nunito/400.css';
import '@fontsource/nunito/700.css';
import '@fontsource/nunito/800.css';
import '@fontsource/nunito/900.css';

import { marca } from './nucleo/marca';
const ESTILO_BOTON = { backgroundColor: '#2E2E2E', color: '#fff', border: 'none', padding: 14, borderRadius: 24 };

async function enviar(url, cuerpo) {
  let r;
  try {
    r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
  } catch (e) { return { ok: false, datos: { error: 'Error de conexión con el servidor' } }; }
  const datos = await r.json().catch(() => ({}));
  return { ok: r.ok, datos };
}

function Mensaje({ id, texto, tipo = 'error' }) {
  return <div id={id} className={`alert-message mb-3${texto ? ` show ${tipo}` : ''}`} style={{ display: texto ? 'block' : 'none' }}>{texto ? (tipo === 'error' ? '⚠️ ' : '') + texto : ''}</div>;
}

function Boton({ cargando, children, ...props }) {
  return <button className={`btn btn-gym w-100 fw-bold${cargando ? ' btn-loading' : ''}`} style={ESTILO_BOTON} disabled={cargando} {...props}>{children}</button>;
}

function Tarjeta({ children }) {
  return (
    <div className="acc-pagina">
      <img src="/img/logo.png" alt={`Logo ${marca()}`} className="acc-logo" />
      <div className="login-card acc-tarjeta">{children}</div>
      <span className="acc-pie">Panel del personal · {marca()}</span>
    </div>
  );
}

function Login() {
  const [correo, setCorreo] = useState('');
  const [clave, setClave] = useState('');
  const [error, setError] = useState('');
  const [campoError, setCampoError] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [ver, setVer] = useState(false);
  const [sacudir, setSacudir] = useState(0); // al fallar, la tarjeta tiembla un instante

  async function ingresar(e) {
    e.preventDefault();
    setError(''); setCampoError(null);
    if (!correo.trim() || !clave) { setSacudir(n => n + 1); return setError('Por favor completa todos los campos'); }
    setCargando(true);
    const { ok, datos } = await enviar('/api/login', { email: correo.trim(), password: clave });
    if (ok && datos.success) { window.location.href = '/dashboard'; return; }
    setCargando(false);
    setError(datos.error || 'Error al iniciar sesión');
    setSacudir(n => n + 1);
    if (datos.error?.includes('no encontrado')) setCampoError('correo');
    else if (datos.error?.includes('Contraseña')) setCampoError('clave');
  }

  return (
    <Tarjeta>
      <div className="acc-cabeza">
        <span className="acc-avatar"><i className="fa-solid fa-user"></i><span className="acc-llave"><i className="fa-solid fa-key"></i></span></span>
        <h1 className="acc-titulo">Iniciar sesión</h1>
        <span className="acc-sub">Entra con tu correo y tu contraseña</span>
      </div>
      <form noValidate id="loginForm" onSubmit={ingresar} key={sacudir} className={sacudir ? 'acc-sacude' : ''}>
        <label className="acc-campo" htmlFor="login-email">
          <span>Correo</span>
          <input type="text" className={`form-control${campoError === 'correo' ? ' input-error' : ''}`} id="login-email" placeholder="nombre@girlfit.com" autoComplete="username" required value={correo} onChange={e => setCorreo(e.target.value)} autoFocus />
        </label>
        <label className="acc-campo" htmlFor="login-password">
          <span>Contraseña</span>
          <span className="acc-clave">
            <input type={ver ? 'text' : 'password'} className={`form-control${campoError === 'clave' ? ' input-error' : ''}`} id="login-password" placeholder="Tu contraseña" autoComplete="current-password" required value={clave} onChange={e => setClave(e.target.value)} />
            <button type="button" className="acc-ver" onClick={() => setVer(v => !v)} aria-label={ver ? 'Ocultar contraseña' : 'Mostrar contraseña'} title={ver ? 'Ocultar' : 'Mostrar'}><i className={`fa-solid ${ver ? 'fa-eye-slash' : 'fa-eye'}`}></i></button>
          </span>
        </label>
        <Mensaje id="login-error" texto={error} />
        <Boton type="submit" cargando={cargando}>{cargando ? 'Entrando…' : 'Ingresar al Sistema'}</Boton>
      </form>
      <div className="text-center">
        <a href="/recuperar" className="link-forgot">¿Olvidaste tu contraseña?</a>
      </div>
    </Tarjeta>
  );
}

// Seis casillas para el código: avanza solo, retrocede con borrar y reparte un código pegado
function CasillasCodigo({ valor, alCambiar }) {
  const casillas = useRef([]);
  const digitos = Array.from({ length: 6 }, (_, i) => valor[i] || '');
  const poner = (lista) => alCambiar(lista.join(''));
  return (
    <div className="otp-container d-flex justify-content-center gap-2 mb-3">
      {digitos.map((d, i) => (
        <input key={i} id={`otp-${i + 1}`} ref={el => { casillas.current[i] = el; }} type="text" inputMode="numeric" maxLength={1}
          className="form-control otp-input text-center" style={{ width: 45, height: 50, fontSize: '1.5rem' }} autoFocus={i === 0}
          value={d}
          onChange={e => {
            const v = e.target.value.replace(/\D/g, '').slice(-1);
            const lista = [...digitos]; lista[i] = v; poner(lista);
            if (v && i < 5) casillas.current[i + 1]?.focus();
          }}
          onKeyDown={e => { if (e.key === 'Backspace' && !d && i > 0) casillas.current[i - 1]?.focus(); }}
          onPaste={e => {
            e.preventDefault();
            const pegado = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
            if (!pegado) return;
            const lista = [...digitos];
            pegado.split('').forEach((c, j) => { lista[j] = c; });
            poner(lista);
            casillas.current[Math.min(pegado.length, 6) - 1]?.focus();
          }} />
      ))}
    </div>
  );
}

function Recuperar() {
  const [paso, setPaso] = useState('correo'); // correo | codigo | clave
  const [correo, setCorreo] = useState('');
  const [codigo, setCodigo] = useState('');
  const [clave, setClave] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [error, setError] = useState('');
  const [exito, setExito] = useState('');
  const [cargando, setCargando] = useState(false);

  async function paso1() {
    setError('');
    const email = correo.trim();
    if (!email) return setError('Ingresa tu correo electrónico');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setError('Ingresa un correo válido');
    setCargando(true);
    const { ok, datos } = await enviar('/api/recuperar', { email });
    setCargando(false);
    if (ok) setPaso('codigo'); else setError(datos.error || 'Error enviando el código');
  }

  async function paso2() {
    setError('');
    if (codigo.length !== 6) return setError('Ingresa el código completo de 6 dígitos');
    setCargando(true);
    const { ok, datos } = await enviar('/api/verificar-codigo', { email: correo.trim(), codigo });
    setCargando(false);
    if (ok && datos.success) setPaso('clave'); else setError(datos.error || 'Código inválido');
  }

  async function paso3() {
    setError('');
    if (!clave || !confirmar) return setError('Completa ambos campos');
    if (clave.length < 8 || !/[A-Za-z]/.test(clave) || !/[0-9]/.test(clave)) return setError('La contraseña debe tener al menos 8 caracteres, con letras y números');
    if (clave !== confirmar) return setError('Las contraseñas no coinciden');
    setCargando(true);
    const { ok, datos } = await enviar('/api/reset-password', { email: correo.trim(), codigo, newPassword: clave });
    setCargando(false);
    if (ok && datos.success) {
      setExito('✅ Contraseña actualizada. Redirigiendo al login...');
      setTimeout(() => { window.location.href = '/login'; }, 2000);
    } else setError(datos.error || 'Error al cambiar contraseña');
  }

  const titulo = (t) => <h4 className="text-center fw-bold mb-3" style={{ color: 'var(--gf-dark, #434547)' }}>{t}</h4>;
  return (
    <Tarjeta relleno="p-4">
      <div className="text-center mb-4">
        <img src="/img/logo.png" alt={`Logo ${marca()}`} className="logo-login" style={{ maxWidth: 150 }} />
      </div>
      {paso === 'correo' ? (
        <form noValidate id="step-email" onSubmit={e => { e.preventDefault(); paso1(); }}>
          {titulo('Recuperar Contraseña')}
          <p className="text-center mb-4 text-muted">Ingresa tu correo registrado y te enviaremos un código de verificación</p>
          <div className="mb-3">
            <input type="email" className="form-control" id="recovery-email" placeholder="tu-correo@email.com" autoFocus required value={correo} onChange={e => setCorreo(e.target.value)} />
          </div>
          <Mensaje id="recovery-error" texto={error} />
          <Boton type="submit" cargando={cargando}>Enviar Código</Boton>
        </form>
      ) : paso === 'codigo' ? (
        <form noValidate id="step-code" onSubmit={e => { e.preventDefault(); paso2(); }}>
          {titulo('Ingresa el Código')}
          <p className="text-center mb-4 text-muted">Hemos enviado un código de 6 dígitos a tu correo</p>
          <CasillasCodigo valor={codigo} alCambiar={setCodigo} />
          <Mensaje id="code-error" texto={error} />
          <Boton type="submit" cargando={cargando}>Verificar Código</Boton>
        </form>
      ) : (
        <form noValidate id="step-newpass" onSubmit={e => { e.preventDefault(); paso3(); }}>
          {titulo('Nueva Contraseña')}
          <div className="mb-3">
            <input type="password" className="form-control" id="new-password" placeholder="Nueva contraseña" autoComplete="new-password" autoFocus required value={clave} onChange={e => setClave(e.target.value)} />
          </div>
          <div className="mb-4">
            <input type="password" className="form-control" id="confirm-password" placeholder="Confirmar contraseña" autoComplete="new-password" required value={confirmar} onChange={e => setConfirmar(e.target.value)} />
          </div>
          <Mensaje id="reset-error" texto={error} />
          <Mensaje id="reset-success" texto={exito} tipo="success" />
          {exito ? null : <Boton type="submit" cargando={cargando}>Cambiar Contraseña</Boton>}
        </form>
      )}
      <div className="text-center mt-4">
        <a href="/login" className="link-forgot" style={{ color: 'var(--gf-dark, #434547)', textDecoration: 'none', fontSize: '0.9rem' }}>Volver al Login</a>
      </div>
    </Tarjeta>
  );
}

const enRecuperar = /^\/recuperar(\.html)?\/?$/i.test(window.location.pathname);
document.title = `${marca()} - ${enRecuperar ? 'Recuperar contraseña' : 'Ingreso'}`;
createRoot(document.getElementById('raiz')).render(<StrictMode>{enRecuperar ? <Recuperar /> : <Login />}</StrictMode>);
