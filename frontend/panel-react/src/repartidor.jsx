// =============================================
// GIRL FIT - Portal del repartidor (/repartidor, en su celular)
// =============================================
// Se abre con el QR del módulo Delivery. Entra con su celular y su PIN de 6 números (el primero es temporal: se lo da recepción y lo cambia).
// Quien aún tiene un PIN antiguo de 4 entra con él, pero antes de seguir crea uno de 6.
// Ve SOLO sus pedidos: En espera (asignado, aún no listo), Listos (puede recogerlos), En camino y Entregados hoy,
// y su Historial: cuántos entregó (hoy, semana, mes y total) y la lista de los entregados.
//   - "Lo recogí": el pedido pasa a En camino y desde ahí su ubicación se ve en el mapa de la clienta.
//   - "Entregado": primero toma una foto de la entrega (obligatoria: la ven el gimnasio y la clienta); si es
//     contraentrega, anota cómo le pagaron (efectivo, Yape, Plin, tarjeta o en partes).
//   - Arriba ve lo que cobró hoy y el efectivo que debe entregar en el gimnasio (rendición).
// Tiempo real (WebSocket): los cambios de recepción llegan por "/web" (área 'delivery'); su ubicación sale por
// "/delivery" cada pocos segundos mientras lleva pedidos (el celular pide permiso; necesita https o localhost).
import { StrictMode, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { io } from 'socket.io-client';
import Mapa, { enlaceGoogle, enlaceWaze } from './componentes/Mapa.jsx';
import './estilos/repartidor.css';

import { marca } from './nucleo/marca';
const soles = (n) => 'S/ ' + Number(n || 0).toFixed(2);

async function pedir(url, cuerpo) {
  let r;
  try {
    r = await fetch(url, {
      method: cuerpo === undefined ? 'GET' : 'POST', credentials: 'same-origin',
      headers: cuerpo === undefined ? {} : { 'Content-Type': 'application/json' }, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo)
    });
  } catch (e) { return { ok: false, status: 0, datos: { error: 'Sin conexión. Revisa tus datos o el wifi.' } }; }
  return { ok: r.ok, status: r.status, datos: await r.json().catch(() => ({})) };
}

// Foto de la entrega: se achica en el celular (máx. 1280 px) para gastar pocos datos y se sube como JPG
function achicarFoto(archivo, lado = 1280) {
  return new Promise((ok, mal) => {
    const img = new Image();
    const url = URL.createObjectURL(archivo);
    img.onload = () => {
      const k = Math.min(1, lado / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(b => (b ? ok(b) : mal(new Error('No se pudo leer la foto'))), 'image/jpeg', 0.8);
    };
    img.onerror = () => { URL.revokeObjectURL(url); ok(archivo); }; // formato que el navegador no dibuja (HEIC): va tal cual
    img.src = url;
  });
}
async function subirFoto(url, archivo) {
  try {
    const blob = await achicarFoto(archivo);
    const r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': blob.type || 'application/octet-stream' }, body: blob });
    return { ok: r.ok, datos: await r.json().catch(() => ({})) };
  } catch (e) { return { ok: false, datos: { error: 'Sin conexión. Revisa tus datos o el wifi.' } }; }
}

function Logo() {
  return <div className="rp-logo"><img src="/img/logo.png" alt={marca()} /><span>Repartidores</span></div>;
}

// Campo de PIN: hasta 6 números, teclado numérico del celular
const LARGO_PIN = 6;
const pinCompleto = (p) => p.length === LARGO_PIN || p.length === 4; // 4: PIN antiguo, solo para entrar o como el actual
function CampoPin({ id, etiqueta, valor, alCambiar, autoFocus }) {
  return (
    <div className="mb-3">
      <label className="form-label fw-semibold" htmlFor={id}>{etiqueta}</label>
      <input id={id} className="form-control form-control-lg rp-pin" type="password" inputMode="numeric" autoComplete="one-time-code" maxLength={LARGO_PIN}
        value={valor} autoFocus={autoFocus} onChange={e => alCambiar(e.target.value.replace(/\D/g, '').slice(0, LARGO_PIN))} />
    </div>
  );
}

function Ingreso({ alEntrar }) {
  const [celular, setCelular] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);
  async function entrar(ev) {
    ev.preventDefault();
    setCargando(true); setError('');
    const r = await pedir('/api/repartidor/ingresar', { celular, pin });
    setCargando(false);
    if (r.ok) alEntrar(pin); else { setError(r.datos.error || 'No se pudo entrar'); setPin(''); }
  }
  return (
    <form className="rp-tarjeta" onSubmit={entrar}>
      <Logo />
      <h1 className="h5 fw-bold mb-3">Entra a tu portal</h1>
      <div className="mb-3">
        <label className="form-label fw-semibold" htmlFor="rp-celular">Tu celular</label>
        <input id="rp-celular" className="form-control form-control-lg" type="tel" inputMode="numeric" autoComplete="tel" placeholder="9XXXXXXXX" maxLength={9}
          value={celular} onChange={e => setCelular(e.target.value.replace(/\D/g, '').slice(0, 9))} />
      </div>
      <CampoPin id="rp-pin" etiqueta="Tu PIN (6 números)" valor={pin} alCambiar={setPin} />
      {error ? <div className="alert alert-danger py-2" role="alert">{error}</div> : null}
      <button className="btn rp-boton w-100" type="submit" disabled={cargando || celular.length !== 9 || !pinCompleto(pin)}>{cargando ? 'Entrando…' : 'Entrar'}</button>
      <p className="small text-muted mt-3 mb-0">¿Primera vez? Usa el PIN temporal que te dio el gimnasio. ¿Aún tienes uno de 4 números? Entra con él y crea uno de 6. ¿Lo olvidaste? Pide que lo reinicien.</p>
      <p className="small mt-2 mb-0"><a href="/paginaweb/pages/repartidores.html">¿Quieres repartir con nosotros? Postula aquí</a></p>
    </form>
  );
}

// primera: debe cambiar el PIN temporal. pinIngreso: el que escribió al entrar (si recargó la página, se lo pide)
function CambiarPin({ alCambiar, primera, pinIngreso }) {
  const [actual, setActual] = useState(primera && pinIngreso ? pinIngreso : '');
  const pedirActual = !primera || !pinIngreso;
  const antiguo = (pinIngreso || '').length === 4; // entró con un PIN de 4: ahora se piden 6
  const [nuevo, setNuevo] = useState('');
  const [repetido, setRepetido] = useState('');
  const [error, setError] = useState('');
  async function guardar(ev) {
    ev.preventDefault();
    if (nuevo !== repetido) return setError('Los dos PIN nuevos no coinciden.');
    const r = await pedir('/api/repartidor/pin', { actual, nuevo });
    if (r.ok) alCambiar(); else setError(r.datos.error || 'No se pudo cambiar');
  }
  return (
    <form className="rp-tarjeta" onSubmit={guardar}>
      <Logo />
      <h1 className="h5 fw-bold mb-1">Crea tu PIN</h1>
      <p className="small text-muted mb-3">{antiguo ? 'Ahora el PIN es de 6 números: crea uno nuevo que solo tú sepas.' : primera ? 'Cambia el PIN temporal que te dio el gimnasio por uno de 6 números que solo tú sepas.' : 'Cambia tu PIN (6 números).'}</p>
      {pedirActual ? <CampoPin id="rp-actual" etiqueta={primera ? 'PIN temporal que te dio el gimnasio (o tu PIN anterior)' : 'PIN actual'} valor={actual} alCambiar={setActual} /> : null}
      <CampoPin id="rp-nuevo" etiqueta="PIN nuevo (6 números)" valor={nuevo} alCambiar={setNuevo} autoFocus />
      <CampoPin id="rp-repetido" etiqueta="Repite el PIN nuevo" valor={repetido} alCambiar={setRepetido} />
      {error ? <div className="alert alert-danger py-2" role="alert">{error}</div> : null}
      <button className="btn rp-boton w-100" type="submit" disabled={!pinCompleto(actual) || nuevo.length !== LARGO_PIN || repetido.length !== LARGO_PIN}>Guardar PIN</button>
    </form>
  );
}

const FILTROS = [['Listo', 'Listos'], ['En espera', 'En espera'], ['En camino', 'En camino'], ['Entregado', 'Entregados hoy']];

function Pedido({ p, yo, alActuar }) {
  const [abierto, setAbierto] = useState(p.etapa === 'En camino');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [metodo, setMetodo] = useState('');
  const [operacion, setOperacion] = useState(''); // Yape o Plin: el número de operación de su comprobante
  const conOperacion = metodo === 'Yape' || metodo === 'Plin';
  // Foto de la entrega (obligatoria antes de "Entregado")
  const [foto, setFoto] = useState(null); // vista previa local
  const [subiendo, setSubiendo] = useState(false);
  const conFoto = p.tiene_foto || !!foto;
  async function elegirFoto(ev) {
    const archivo = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!archivo) return;
    setSubiendo(true); setError('');
    const r = await subirFoto(`/api/repartidor/pedidos/${p.id}/foto`, archivo);
    setSubiendo(false);
    if (r.ok) setFoto(f => { if (f) URL.revokeObjectURL(f); return URL.createObjectURL(archivo); });
    else setError(r.datos.error || 'No se pudo subir la foto');
  }
  // Misma regla que el servidor (backend/src/utils/operacion.js): solo números (Yape 6 a 10, Plin 6 a 12), nada de 111111
  const opValida = (m, v) => { const x = String(v || '').replace(/[\s-]/g, ''); return (m === 'Plin' ? /^\d{6,12}$/ : /^\d{6,10}$/).test(x) && !/^(.)\1+$/.test(x); };
  const operacionOk = !conOperacion || opValida(metodo, operacion);
  // En partes: efectivo + Yape, Plin o tarjeta (las dos partes suman lo que hay que cobrar)
  const [efectivo, setEfectivo] = useState('');
  const [otro, setOtro] = useState('Yape');
  const cent = (v) => Math.round((Number(String(v).replace(',', '.')) || 0) * 100);
  const restoOtro = Math.max(0, cent(p.por_cobrar) - cent(efectivo)) / 100;
  const otroConOp = otro !== 'Tarjeta';
  const partesOk = metodo === 'Mixto' && cent(efectivo) > 0 && cent(efectivo) < cent(p.por_cobrar) && (!otroConOp || opValida(otro, operacion));
  const cuerpoCobro = metodo === 'Mixto'
    ? { metodo_pago: 'Mixto', partes: [{ metodo_pago: 'Efectivo', monto: cent(efectivo) / 100 }, { metodo_pago: otro, monto: restoOtro, ...(otroConOp ? { operacion } : {}) }] }
    : { metodo_pago: metodo, ...(conOperacion ? { operacion } : {}) };
  // siguiente: a qué filtro pasa el pedido (así no desaparece de la vista)
  async function hacer(url, cuerpo = {}, siguiente) {
    setOcupado(true); setError('');
    const r = await pedir(url, cuerpo);
    setOcupado(false);
    if (r.ok) alActuar(siguiente); else setError(r.datos.error || 'No se pudo');
  }
  const hayPunto = p.destino_lat !== null;
  return (
    <article className={`rp-pedido etapa-${p.etapa.replace(' ', '-').toLowerCase()}`} data-pedido={p.id}>
      <header className="d-flex justify-content-between align-items-start gap-2" onClick={() => setAbierto(a => !a)}>
        <div>
          <div className="fw-bold">Pedido #{p.id} · {p.distrito_envio}</div>
          <div className="small">{p.direccion_envio}</div>
          <div className="small text-muted">{p.productos}</div>
        </div>
        <span className={`rp-etapa ${p.etapa.replace(' ', '-').toLowerCase()}`}>{p.etapa}</span>
      </header>
      {p.por_cobrar > 0 ? <div className="rp-cobrar"><i className="fas fa-hand-holding-usd me-1"></i>Cobra al entregar: <b>{soles(p.por_cobrar)}</b>
        {p.vuelto > 0 ? <div className="rp-vuelto" data-vuelto={p.id}><i className="fas fa-coins me-1"></i>Paga con {soles(p.paga_con)} en efectivo: lleva <b>{soles(p.vuelto)}</b> de vuelto</div> : null}</div>
        : <div className="small text-success mt-1"><i className="fas fa-check-circle me-1"></i>Ya está pagado</div>}
      {abierto ? (
        <div className="mt-2">
          {p.referencia_envio ? <div className="small"><b>Referencia:</b> {p.referencia_envio}</div> : null}
          <div className="small mb-2"><a href={`tel:${p.celular_envio}`}><i className="fas fa-phone me-1"></i>Llamar a la clienta ({p.celular_envio})</a></div>
          {hayPunto ? (
            <>
              <Mapa alto={220} puntos={[{ id: 'd', lat: p.destino_lat, lng: p.destino_lng, tipo: 'destino', texto: p.direccion_envio },
                ...(yo ? [{ id: 'yo', lat: yo.lat, lng: yo.lng, tipo: 'repartidor', texto: 'Tú' }] : [])]} ajustar={false} />
              <div className="d-flex gap-2 mt-2">
                <a className="btn btn-outline-secondary btn-sm flex-fill" href={enlaceGoogle(p.destino_lat, p.destino_lng)} target="_blank" rel="noopener noreferrer"><i className="fas fa-route me-1"></i>Google Maps</a>
                <a className="btn btn-outline-secondary btn-sm flex-fill" href={enlaceWaze(p.destino_lat, p.destino_lng)} target="_blank" rel="noopener noreferrer"><i className="fab fa-waze me-1"></i>Waze</a>
              </div>
            </>
          ) : <div className="small text-muted">La clienta no marcó el punto en el mapa: guíate por la dirección y llámala.</div>}
        </div>
      ) : null}
      {error ? <div className="alert alert-danger py-2 small mt-2 mb-0">{error}</div> : null}
      <div className="mt-2">
        {p.etapa === 'En espera' ? <div className="small text-muted"><i className="fas fa-hourglass-half me-1"></i>El gimnasio aún lo está preparando. Te avisamos aquí cuando esté listo.</div> : null}
        {p.etapa === 'Listo' ? <button className="btn rp-boton w-100" disabled={ocupado} onClick={() => hacer(`/api/repartidor/pedidos/${p.id}/recoger`, {}, 'En camino')}><i className="fas fa-box me-2"></i>Lo recogí, voy en camino</button> : null}
        {p.etapa === 'En camino' ? (
          <>
            {p.por_cobrar > 0 ? (
              <select className="form-select mb-2" aria-label="Cómo te pagó" value={metodo} onChange={e => setMetodo(e.target.value)}>
                <option value="">¿Cómo te pagó?</option><option>Efectivo</option><option>Yape</option><option>Plin</option><option value="Tarjeta">Tarjeta (POS)</option><option value="Mixto">En partes (efectivo + otro)</option>
              </select>
            ) : null}
            {p.por_cobrar > 0 && metodo === 'Mixto' ? (
              <div className="mb-2">
                <div className="input-group mb-2"><span className="input-group-text">Efectivo S/</span>
                  <input className="form-control" inputMode="decimal" aria-label="Monto en efectivo" placeholder="0.00" value={efectivo} onChange={e => setEfectivo(e.target.value.replace(/[^\d.,]/g, ''))} /></div>
                <div className="input-group mb-2">
                  <select className="form-select" style={{ maxWidth: 110 }} aria-label="Yape, Plin o tarjeta" value={otro} onChange={e => setOtro(e.target.value)}><option>Yape</option><option>Plin</option><option value="Tarjeta">Tarjeta</option></select>
                  <span className="input-group-text">S/ {restoOtro.toFixed(2)}</span></div>
                {otroConOp ? <input className="form-control" aria-label="Número de operación" maxLength={40} autoComplete="off" inputMode="numeric"
                  placeholder={`N.º de operación del ${otro}`} value={operacion} onChange={e => setOperacion(e.target.value)} /> : null}
              </div>
            ) : null}
            {p.por_cobrar > 0 && conOperacion ? (
              <input className="form-control mb-2" aria-label="Número de operación" maxLength={40} autoComplete="off" inputMode="numeric"
                placeholder={`N.º de operación del ${metodo} (en su comprobante)`} value={operacion} onChange={e => setOperacion(e.target.value)} />
            ) : null}
            <div className="rp-foto-entrega mb-2">
              {foto ? <img src={foto} alt="Foto de la entrega" className="rp-foto-previa" /> : null}
              <label className={`btn w-100 ${conFoto ? 'btn-outline-secondary btn-sm' : 'btn-outline-dark fw-bold'}`}>
                <input type="file" accept="image/*" capture="environment" hidden onChange={elegirFoto} disabled={subiendo} data-foto-entrega={p.id} />
                <i className="fas fa-camera me-2"></i>{subiendo ? 'Subiendo foto…' : conFoto ? 'Foto lista · tomar otra' : 'Tomar foto de la entrega'}
              </label>
              {!conFoto ? <div className="small text-muted mt-1">Obligatoria: el pedido en manos de la clienta o en la puerta.</div> : null}
            </div>
            <button className="btn btn-success w-100 fw-bold" disabled={ocupado || subiendo || !conFoto || (p.por_cobrar > 0 && (!metodo || (metodo === 'Mixto' ? !partesOk : !operacionOk)))}
              onClick={() => hacer(`/api/repartidor/pedidos/${p.id}/entregar`, p.por_cobrar > 0 ? cuerpoCobro : {}, 'Entregado')}>
              <i className="fas fa-check me-2"></i>Entregado
            </button>
          </>
        ) : null}
        {p.etapa === 'Entregado' ? <div className="small text-success"><i className="fas fa-check-double me-1"></i>Entregado {p.entregado_en ? `a las ${p.entregado_en.slice(11)}` : ''}</div> : null}
      </div>
    </article>
  );
}

// Historial: cuántos pedidos entregó (hoy, semana, mes, total) y la lista del periodo de 10 en 10
const PERIODOS_HISTORIAL = [['semana', 'Esta semana'], ['mes', 'Este mes'], ['todo', 'Todo']];
const fechaCorta = (t) => { const [f, h] = String(t || '').split(' '); const [a, m, d] = f.split('-'); return d ? `${d}/${m}/${a} ${h || ''}`.trim() : ''; };
function Historial({ version }) {
  const [periodo, setPeriodo] = useState('semana');
  const [pagina, setPagina] = useState(1);
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let vigente = true;
    pedir(`/api/repartidor/historial?periodo=${periodo}&pagina=${pagina}`).then(r => {
      if (!vigente) return;
      if (r.ok) { setDatos(r.datos); setError(''); } else setError(r.datos.error || 'No se pudo cargar tu historial');
    });
    return () => { vigente = false; };
  }, [periodo, pagina, version]);
  const elegir = (p) => { setPeriodo(p); setPagina(1); };
  const res = datos ? datos.resumen : null;
  return (
    <div id="rp-historial">
      {error ? <div className="alert alert-danger">{error}</div> : null}
      {res ? (
        <div className="rp-resumen">
          {[['Hoy', res.hoy], ['Semana', res.semana], ['Mes', res.mes], ['Total', res.total]].map(([t, n]) => (
            <div key={t} className="rp-cifra"><b>{n}</b><span>{t}</span></div>
          ))}
        </div>
      ) : null}
      <div className="rp-periodos" role="group" aria-label="Periodo">
        {PERIODOS_HISTORIAL.map(([id, texto]) => (
          <button key={id} type="button" data-periodo={id} className={`btn btn-sm ${periodo === id ? 'rp-boton' : 'btn-outline-secondary'}`} onClick={() => elegir(id)}>{texto}</button>
        ))}
      </div>
      {datos === null ? <p className="text-muted text-center mt-4">Cargando tu historial…</p> : (
        <>
          <p className="small text-muted mb-2">
            {datos.cantidad} {datos.cantidad === 1 ? 'pedido entregado' : 'pedidos entregados'}
            {res.cobrado > 0 ? <> · cobraste al entregar <b>{soles(res.cobrado)}</b></> : null}
          </p>
          {!datos.pedidos.length ? <p className="text-muted text-center mt-4"><i className="fas fa-history fa-2x d-block mb-2"></i>No entregaste pedidos en este periodo.</p>
            : datos.pedidos.map(p => (
              <article key={p.id} className="rp-pedido etapa-entregado" data-historial={p.id}>
                <div className="d-flex justify-content-between gap-2">
                  <div className="fw-bold">Pedido #{p.id} · {p.distrito_envio}</div>
                  <div className="small text-muted text-nowrap">{fechaCorta(p.entregado_en)}</div>
                </div>
                <div className="small">{p.direccion_envio}</div>
                <div className="small text-muted">{p.productos}</div>
                <div className="small mt-1">{p.contraentrega ? <>Cobraste <b>{soles(p.total)}</b>{p.metodo_pago ? ` (${p.metodo_pago === 'Mixto' ? 'en partes' : p.metodo_pago})` : ''}</> : <span className="text-success">Ya estaba pagado</span>}</div>
              </article>
            ))}
          {datos.paginas > 1 ? (
            <div className="d-flex justify-content-between align-items-center mt-2">
              <button type="button" className="btn btn-sm btn-outline-secondary" disabled={pagina <= 1} onClick={() => setPagina(n => n - 1)}>Anteriores</button>
              <span className="small text-muted">Página {datos.pagina} de {datos.paginas}</span>
              <button type="button" className="btn btn-sm btn-outline-secondary" disabled={pagina >= datos.paginas} onClick={() => setPagina(n => n + 1)}>Siguientes</button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

// Comparte la ubicación mientras tenga pedidos en camino (o listos para recoger)
function useUbicacion(activa) {
  const [yo, setYo] = useState(null);
  const [aviso, setAviso] = useState('');
  const socket = useRef(null);
  useEffect(() => {
    if (!activa) return undefined;
    if (!window.isSecureContext || !navigator.geolocation) {
      setAviso('Tu ubicación no se puede compartir con esta dirección: abre el portal con el QR del gimnasio (https).');
      return undefined;
    }
    // Conexión propia: así siempre lleva la sesión con la que entró (no la de antes de ingresar)
    socket.current = io('/delivery', { transports: ['websocket', 'polling'], forceNew: true });
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const punto = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setYo(punto); setAviso('');
        socket.current.emit('ubicacion', punto);
      },
      (e) => setAviso(e.code === 1 ? 'Permite la ubicación para que la clienta vea por dónde vas.' : 'No se pudo leer tu ubicación.'),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 }
    );
    return () => { navigator.geolocation.clearWatch(id); socket.current.close(); };
  }, [activa]);
  return { yo, aviso };
}

function Portal({ perfil, alSalir, alCambiarPin }) {
  const [pedidos, setPedidos] = useState(null);
  const [filtro, setFiltro] = useState('Listo');
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0); // cambia con cada aviso en vivo: el historial se vuelve a pedir
  const [cuentas, setCuentas] = useState(null); // lo cobrado hoy y lo que debe rendir
  const cargar = useCallback(async () => {
    setVersion(v => v + 1);
    pedir('/api/repartidor/rendicion').then(r => { if (r.ok) setCuentas(r.datos); });
    const r = await pedir('/api/repartidor/pedidos');
    if (r.status === 401) return alSalir();
    if (r.ok) { setPedidos(r.datos); setError(''); } else setError(r.datos.error || 'No se pudo cargar');
  }, [alSalir]);
  useEffect(() => { cargar(); }, [cargar]);
  // Recepción asigna o marca listo: llega solo, sin recargar
  useEffect(() => {
    const s = io('/web', { transports: ['websocket', 'polling'] });
    s.on('actualizado', (d) => { if (d && d.areas && d.areas.includes('delivery')) cargar(); });
    const volver = () => { if (document.visibilityState === 'visible') cargar(); };
    document.addEventListener('visibilitychange', volver);
    return () => { s.close(); document.removeEventListener('visibilitychange', volver); };
  }, [cargar]);
  // Al abrir: el primer filtro que tenga algo
  const lista = pedidos || [];
  const primeraVez = useRef(true);
  useEffect(() => {
    if (!pedidos || !primeraVez.current) return;
    primeraVez.current = false;
    const conAlgo = ['En camino', 'Listo', 'En espera'].find(e => pedidos.some(p => p.etapa === e));
    if (conAlgo) setFiltro(conAlgo);
  }, [pedidos]);

  const enCamino = lista.some(p => p.etapa === 'En camino');
  const { yo, aviso } = useUbicacion(enCamino);
  const visibles = lista.filter(p => p.etapa === filtro);
  async function salir() { await pedir('/api/repartidor/salir', {}); alSalir(); }

  return (
    <div className="rp-portal">
      <header className="rp-cabecera">
        {perfil.tiene_foto ? <img className="rp-foto" src={`/api/repartidor/foto?v=${perfil.foto_version}`} alt="" /> : <span className="rp-foto vacia"><i className="fas fa-user"></i></span>}
        <div className="flex-grow-1">
          <div className="fw-bold">Hola, {perfil.nombres}</div>
          <div className="small opacity-75">{perfil.vehiculo}{perfil.placa ? ` · ${perfil.placa}` : ''}</div>
        </div>
        <button type="button" className="btn btn-sm btn-light" onClick={alCambiarPin} title="Cambiar PIN"><i className="fas fa-key"></i></button>
        <button type="button" className="btn btn-sm btn-light" onClick={salir} title="Salir"><i className="fas fa-sign-out-alt"></i></button>
      </header>
      {enCamino ? <div className={`rp-gps ${aviso ? 'mal' : 'ok'}`}><i className={`fas ${aviso ? 'fa-location-slash' : 'fa-location-arrow'} me-2`}></i>{aviso || 'Compartiendo tu ubicación con la clienta'}</div> : null}
      {cuentas && (cuentas.por_rendir.pedidos > 0 || cuentas.hoy.entregados > 0) ? (
        <div className="rp-rendicion" id="rp-rendicion">
          {cuentas.por_rendir.efectivo > 0
            ? <div className="fw-bold"><i className="fas fa-hand-holding-usd me-2"></i>Entrega hoy en el gimnasio: {soles(cuentas.por_rendir.efectivo)} en efectivo</div>
            : <div className="fw-bold"><i className="fas fa-check-circle me-2"></i>No debes efectivo al gimnasio</div>}
          <div className="small">Hoy: {cuentas.hoy.entregados} {cuentas.hoy.entregados === 1 ? 'entrega' : 'entregas'} · Yape/Plin {soles(cuentas.hoy.yape_plin)} · Tarjeta {soles(cuentas.hoy.tarjeta)} · Efectivo {soles(cuentas.hoy.efectivo)}</div>
        </div>
      ) : null}
      <nav className="rp-filtros" role="tablist">
        {FILTROS.map(([id, texto]) => {
          const n = lista.filter(p => p.etapa === id).length;
          return <button key={id} type="button" role="tab" aria-selected={filtro === id} className={`rp-filtro${filtro === id ? ' activo' : ''}`} onClick={() => setFiltro(id)}>{texto}{n ? <span className="rp-n">{n}</span> : null}</button>;
        })}
        <button type="button" role="tab" aria-selected={filtro === 'Historial'} className={`rp-filtro${filtro === 'Historial' ? ' activo' : ''}`} onClick={() => setFiltro('Historial')}>Historial</button>
      </nav>
      <main className="rp-lista" id="rp-lista">
        {error ? <div className="alert alert-danger">{error}</div> : null}
        {filtro === 'Historial' ? <Historial version={version} />
          : pedidos === null ? <p className="text-muted text-center mt-4">Cargando tus pedidos…</p>
          : !visibles.length ? <p className="text-muted text-center mt-4"><i className="fas fa-motorcycle fa-2x d-block mb-2"></i>{filtro === 'Listo' ? 'No tienes pedidos listos para recoger.' : filtro === 'En espera' ? 'No tienes pedidos en espera.' : filtro === 'En camino' ? 'No llevas pedidos ahora.' : 'Todavía no entregas pedidos hoy.'}</p>
            : visibles.map(p => <Pedido key={p.id} p={p} yo={yo} alActuar={(siguiente) => { if (siguiente) setFiltro(siguiente); cargar(); }} />)}
      </main>
    </div>
  );
}

function App() {
  const [perfil, setPerfil] = useState(undefined); // undefined = revisando, null = sin sesión
  const [cambiando, setCambiando] = useState(false);
  const [pinIngreso, setPinIngreso] = useState('');
  const cargar = useCallback(async () => {
    const r = await pedir('/api/repartidor/yo');
    setPerfil(r.ok ? r.datos : null);
  }, []);
  useEffect(() => { cargar(); }, [cargar]);
  const salir = useCallback(() => setPerfil(null), []);

  if (perfil === undefined) return <p className="text-center text-muted mt-5">Cargando…</p>;
  if (!perfil) return <div className="rp-centro"><Ingreso alEntrar={(pin) => { setPinIngreso(pin); cargar(); }} /></div>;
  if (perfil.debe_cambiar_pin || cambiando) {
    return <div className="rp-centro"><CambiarPin primera={perfil.debe_cambiar_pin} pinIngreso={pinIngreso} alCambiar={() => { setCambiando(false); setPinIngreso(''); cargar(); }} /></div>;
  }
  return <Portal perfil={perfil} alSalir={salir} alCambiarPin={() => setCambiando(true)} />;
}

createRoot(document.getElementById('raiz')).render(<StrictMode><App /></StrictMode>);
