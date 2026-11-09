// =============================================
// GIRL FIT - Dirección de un punto del mapa (delivery)
// =============================================
// Cuando la clienta marca su casa en el mapa, se buscan la calle y el distrito en Nominatim (OpenStreetMap, gratis).
// Pasa por el servidor porque Nominatim pide identificarse y como mucho UNA consulta por segundo para todo el sistema:
// las consultas hacen fila y las respuestas se guardan un rato (el mismo punto no se vuelve a preguntar).
// Si Nominatim no responde, se devuelve vacío y la clienta escribe la dirección a mano.
const { AppError } = require('../utils/errores');
const { puntoMapa } = require('./deliveryService');

const servidor = () => process.env.NOMINATIM_URL || 'https://nominatim.openstreetmap.org';
const AGENTE = 'GIRLFIT-Gimnasio/1.0 (delivery de la tienda web)';
const ESPERA_MS = 1100;
const cache = new Map(); // "lat,lng" redondeado a ~10 m -> { direccion, distrito }
const MAX_CACHE = 2000;

let fila = Promise.resolve();
let ultima = 0;
// Respeta el límite de Nominatim: una consulta por segundo, una detrás de otra
function enFila(tarea) {
  const turno = fila.then(async () => {
    const falta = ultima + ESPERA_MS - Date.now();
    if (falta > 0) await new Promise(r => setTimeout(r, falta));
    ultima = Date.now();
    return tarea();
  });
  fila = turno.catch(() => {});
  return turno;
}

// Del detalle de Nominatim a lo que pide el formulario. En Lima el distrito llega en "city" (Miraflores, San Isidro...)
function armar(a = {}) {
  const calle = [a.road || a.pedestrian || a.footway || a.path, a.house_number].filter(Boolean).join(' ');
  return {
    direccion: calle,
    distrito: a.city || a.town || a.village || a.municipality || a.suburb || '',
    zona: a.neighbourhood || a.quarter || a.residential || '' // urbanización o barrio: sirve de referencia
  };
}

async function deUnPunto(lat, lng) {
  const p = puntoMapa(lat, lng);
  if (p.lat === null) throw new AppError('Marca un punto en el mapa.');
  const clave = `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`;
  if (cache.has(clave)) return cache.get(clave);
  const r = await enFila(async () => {
    const url = `${servidor()}/reverse?format=jsonv2&zoom=18&addressdetails=1&accept-language=es&lat=${p.lat}&lon=${p.lng}`;
    const res = await fetch(url, { headers: { 'User-Agent': AGENTE }, signal: AbortSignal.timeout(6000) });
    if (!res.ok) throw new Error(`Nominatim respondió ${res.status}`);
    return armar((await res.json()).address);
  }).catch((e) => { console.warn('[direccion] No se pudo buscar la dirección:', e.message); return null; });
  if (!r) return { direccion: '', distrito: '', zona: '' }; // sin guardar: la próxima vez se vuelve a intentar
  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
  cache.set(clave, r);
  return r;
}

module.exports = { deUnPunto, armar };
