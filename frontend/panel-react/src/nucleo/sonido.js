// Sonido de los avisos de la campana (pedido web, inscripción, renovación, delivery, reclamo...).
// Se genera con el navegador (Web Audio): no hay archivo de audio que descargar. Los navegadores no dejan sonar nada
// hasta que la persona toca la página una vez; al primer clic o tecla se "desbloquea" solo.
// Se puede apagar desde la campana; la elección se guarda en este equipo.
const CLAVE = 'gf_sonido_avisos';
let contexto = null;

function audio() {
  if (contexto) return contexto;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  contexto = Ctx ? new Ctx() : null;
  return contexto;
}
// Desbloqueo al primer gesto (política de reproducción automática de los navegadores)
const desbloquear = () => { const c = audio(); if (c && c.state === 'suspended') c.resume().catch(() => {}); };
['pointerdown', 'keydown'].forEach(ev => window.addEventListener(ev, desbloquear, { once: true, capture: true }));

export function sonidoActivado() {
  try { return localStorage.getItem(CLAVE) !== 'no'; } catch (e) { return true; }
}
export function cambiarSonido(si) {
  try { localStorage.setItem(CLAVE, si ? 'si' : 'no'); } catch (e) { /* sin almacenamiento */ }
  if (si) sonar('prueba');
}

// Notas cortas tipo campanita. Las ventas (pedido, inscripción, renovación) suenan con tres notas para distinguirlas.
const MELODIAS = {
  venta: [[880, 0], [1175, 0.13], [1568, 0.26]],
  normal: [[988, 0], [1319, 0.15]]
};
const TIPO_VENTA = new Set(['pedido', 'inscripcion', 'renovacion', 'comprobante']);

export function sonar(tipo) {
  if (tipo !== 'prueba' && !sonidoActivado()) return;
  const c = audio();
  if (!c) return;
  if (c.state === 'suspended') c.resume().catch(() => {});
  const ahora = c.currentTime + 0.02;
  (TIPO_VENTA.has(tipo) || tipo === 'prueba' ? MELODIAS.venta : MELODIAS.normal).forEach(([frecuencia, desde]) => {
    const osc = c.createOscillator();
    const vol = c.createGain();
    osc.type = 'sine';
    osc.frequency.value = frecuencia;
    vol.gain.setValueAtTime(0.0001, ahora + desde);
    vol.gain.exponentialRampToValueAtTime(0.25, ahora + desde + 0.02);
    vol.gain.exponentialRampToValueAtTime(0.0001, ahora + desde + 0.45);
    osc.connect(vol).connect(c.destination);
    osc.start(ahora + desde);
    osc.stop(ahora + desde + 0.5);
  });
}

// Aviso del sistema operativo (Windows/Android) cuando el panel está en otra pestaña o minimizado.
// Solo si la persona dio permiso desde la campana.
export const puedeAvisarSistema = () => typeof Notification !== 'undefined';
export const permisoSistema = () => (puedeAvisarSistema() ? Notification.permission : 'denied');
export const pedirPermisoSistema = () => (puedeAvisarSistema() ? Notification.requestPermission().catch(() => 'denied') : Promise.resolve('denied'));
export function avisoSistema(titulo, detalle, alTocar) {
  if (!puedeAvisarSistema() || Notification.permission !== 'granted' || !document.hidden) return;
  try {
    const n = new Notification(titulo, { body: detalle || '', icon: '/img/favicon.png', tag: 'girlfit-' + titulo });
    n.onclick = () => { window.focus(); if (alTocar) alTocar(); n.close(); };
  } catch (e) { /* el navegador no lo permite */ }
}
