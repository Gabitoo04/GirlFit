// =============================================
// GIRL FIT - Dirección de un punto del mapa (delivery)
// =============================================
// Cuando la clienta marca su casa en el mapa, se buscan la calle y el distrito en Nominatim (OpenStreetMap, gratis).
// Pasa por el servidor porque Nominatim pide identificarse y como mucho UNA consulta por segundo para todo el sistema:
// las consultas hacen fila y las respuestas se guardan un rato (el mismo punto no se vuelve a preguntar).
// Si Nominatim no responde, se devuelve vacío y la clienta escribe la dirección a mano.
// También al revés: con la dirección escrita se busca el punto y el pin se mueve solo (la clienta lo confirma).
// Sugerencias mientras escribe (como las apps de delivery): Photon (buscador de OpenStreetMap hecho para autocompletar,
// gratis y sin clave). Las búsquedas se centran en la sede del gimnasio (antes se preferían las calles de Lima y una
// dirección de Chiclayo terminaba en otra calle con el mismo nombre). No se cierra a Perú: sirve también fuera.
const { AppError } = require('../utils/errores');
const { puntoMapa } = require('./deliveryService');

const servidor = () => process.env.NOMINATIM_URL || 'https://nominatim.openstreetmap.org';
const photonUrl = () => process.env.PHOTON_URL || 'https://photon.komoot.io';
const LIMA = { lat: -12.0464, lng: -77.0428 };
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

// Centro de las búsquedas: la primera sede activa con ubicación (se guarda 5 minutos); si no hay, Lima
let centroGuardado = null;
async function centro() {
  if (centroGuardado && centroGuardado.hasta > Date.now()) return centroGuardado.punto;
  let punto = LIMA;
  try {
    const [[s]] = await require('../config/db').pool.query(
      "SELECT latitud, longitud FROM sedes WHERE estado = 'Activo' AND latitud IS NOT NULL AND longitud IS NOT NULL ORDER BY orden, id LIMIT 1");
    if (s) punto = { lat: Number(s.latitud), lng: Number(s.longitud) };
  } catch (e) { /* sin base: Lima */ }
  centroGuardado = { punto, hasta: Date.now() + 5 * 60 * 1000 };
  return punto;
}

async function photon(ruta, params) {
  const res = await fetch(`${photonUrl()}${ruta}?${new URLSearchParams(params)}`, { headers: { 'User-Agent': AGENTE }, signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`Photon respondió ${res.status}`);
  return (await res.json()).features || [];
}

// De un resultado de Photon a lo que pide el formulario. El distrito: "district" (en Perú es el distrito) o la ciudad
function dePhoton(f, numeroEscrito = '') {
  const p = f.properties || {};
  const esCalle = p.type === 'street' || p.osm_key === 'highway';
  const calle = esCalle ? p.name : (p.street || '');
  const numero = p.housenumber || (esCalle ? numeroEscrito : ''); // a un local o parque no se le pone el número escrito
  const direccion = [calle, numero].filter(Boolean).join(' ');
  const distrito = p.district || p.city || p.locality || p.county || '';
  const lugar = !esCalle && p.name && p.name !== calle ? p.name : ''; // un local, parque o colegio: sirve de referencia
  const detalle = [distrito, p.city && p.city !== distrito ? p.city : '', p.county && p.county !== distrito && p.county !== p.city ? p.county : '', p.state, p.country && p.countrycode !== 'PE' ? p.country : '']
    .filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(', ');
  const [lng, lat] = (f.geometry && f.geometry.coordinates) || [];
  return { titulo: lugar || direccion || distrito, direccion: direccion || lugar, distrito, zona: lugar || '', esCalle,
    detalle: lugar && direccion ? `${direccion} · ${detalle}` : detalle, exacto: !!p.housenumber,
    lat: +Number(lat).toFixed(6), lng: +Number(lng).toFixed(6) };
}

// Lo escrito, listo para buscar: sin "#", "N°" ni departamento; el número de la casa se guarda aparte
function limpiarConsulta(texto) {
  let q = sinInterior(String(texto || '').slice(0, 120)).replace(/#|\bn[°º.]\s*/gi, ' ');
  ABREVIATURAS.forEach(([re, txt]) => { q = q.replace(re, txt); });
  const numero = (q.match(/\b(\d{1,5}[a-z]?)\b/i) || [])[1] || '';
  // Se busca sin el número: con él, el buscador prefiere casas con ese número en otros países antes que la calle de acá
  const sinNumero = q.replace(/\b\d{1,5}[a-z]?\b/gi, ' ').replace(/\s+/g, ' ').trim();
  return { q: q.replace(/\s+/g, ' ').trim(), sinNumero: sinNumero || q.trim(), numero };
}

// Sugerencias mientras escribe: calles (y lugares) con su distrito, ciudad y región, las más cercanas al gimnasio primero
async function sugerir(texto, lat, lng) {
  const { sinNumero: q, numero } = limpiarConsulta(texto);
  if (q.replace(/[^a-záéíóúñ0-9]/gi, '').length < 3) return [];
  const cerca = puntoMapa(lat, lng).lat !== null ? puntoMapa(lat, lng) : await centro();
  const clave = `s:${q.toLowerCase()}|${cerca.lat.toFixed(2)},${cerca.lng.toFixed(2)}`;
  if (cache.has(clave)) return cache.get(clave);
  let lista;
  try {
    const f = await photon('/api/', { q, lat: cerca.lat, lon: cerca.lng, limit: 10, lang: 'default', location_bias_scale: 0.1, zoom: 13 });
    const vistos = new Set();
    lista = f.map(x => dePhoton(x, numero)).filter(x => {
      const k = `${x.titulo}|${x.distrito}`.toLowerCase();
      if (!x.titulo || !Number.isFinite(x.lat) || vistos.has(k)) return false;
      vistos.add(k); return true;
    }).sort((a, b) => Number(b.esCalle) - Number(a.esCalle)).slice(0, 6); // primero las calles, luego los lugares
  } catch (e) { console.warn('[direccion] Sin sugerencias:', e.message); return []; }
  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
  cache.set(clave, lista);
  return lista;
}

async function deUnPunto(lat, lng) {
  const p = puntoMapa(lat, lng);
  if (p.lat === null) throw new AppError('Marca un punto en el mapa.');
  const clave = `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`;
  if (cache.has(clave)) return cache.get(clave);
  // Primero Photon (trae bien el distrito también fuera de Lima); si no responde, Nominatim
  let r = await photon('/reverse', { lat: p.lat, lon: p.lng, lang: 'default', limit: 1 })
    .then(f => (f[0] ? (({ direccion, distrito, zona }) => ({ direccion, distrito, zona }))(dePhoton(f[0])) : null))
    .catch(() => null);
  if (r && !r.direccion && !r.distrito) r = null;
  if (!r) r = await enFila(async () => {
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

// ---------- De la dirección escrita al punto del mapa ----------
// Abreviaturas comunes en Lima que Nominatim no entiende
const ABREVIATURAS = [[/\bjr\.?(?=\s)/gi, 'Jirón'], [/\bav(da)?\.?(?=\s)/gi, 'Avenida'], [/\bca(ll)?\.?(?=\s)/gi, 'Calle'],
  [/\bpsje?\.?(?=\s)/gi, 'Pasaje'], [/\bprol\.?(?=\s)/gi, 'Prolongación'], [/\bmlc\.?(?=\s)/gi, 'Malecón']];
const DISTRITOS = { surco: 'Santiago de Surco', smp: 'San Martín de Porres', sjl: 'San Juan de Lurigancho', sjm: 'San Juan de Miraflores',
  vmt: 'Villa María del Triunfo', ves: 'Villa El Salvador', 'cercado': 'Lima', 'cercado de lima': 'Lima', magdalena: 'Magdalena del Mar', 'pueblo libre': 'Pueblo Libre' };
// Lo que no sirve para ubicar la casa en el mapa: departamento, interior, piso
const sinInterior = (t) => t.replace(/,?\s*\b(dpto|dpt|depa|departamento|int|interior|piso|of|oficina)\b\.?\s*[\w-]+/gi, '').trim();

function variantes(direccion, distrito) {
  const dist = DISTRITOS[distrito.toLowerCase()] || distrito;
  let calle = sinInterior(direccion);
  ABREVIATURAS.forEach(([re, txt]) => { calle = calle.replace(re, txt); });
  const sinNumero = calle.replace(/\s*(n[°º.]?\s*)?\d+[a-z]?\b.*$/i, '').trim();
  return [...new Set([`${direccion}, ${distrito}`, `${calle}, ${dist}`, sinNumero && `${sinNumero}, ${dist}`].filter(Boolean))];
}

async function buscar(q) {
  // Prefiere la zona del gimnasio (sin cerrarse a ella)
  const c = await centro();
  const url = `${servidor()}/search?format=jsonv2&limit=1&accept-language=es&viewbox=${c.lng - 0.35},${c.lat + 0.35},${c.lng + 0.35},${c.lat - 0.35}&q=${encodeURIComponent(q)}`;
  const res = await fetch(url, { headers: { 'User-Agent': AGENTE }, signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`Nominatim respondió ${res.status}`);
  const [r] = await res.json();
  return r ? { lat: +Number(r.lat).toFixed(6), lng: +Number(r.lon).toFixed(6) } : null;
}

async function deUnaDireccion(direccion, distrito) {
  const dir = String(direccion || '').trim().slice(0, 200), dist = String(distrito || '').trim().slice(0, 80);
  if (dir.length < 4 || !dist) throw new AppError('Escribe la dirección y el distrito.');
  const clave = `q:${dir.toLowerCase()}|${dist.toLowerCase()}`;
  if (cache.has(clave)) return cache.get(clave);
  let punto = null, fallo = false, usada = '';
  // Photon primero (centrado en el gimnasio); Nominatim si no encuentra
  try {
    const { sinNumero: limpia, numero } = limpiarConsulta(dir);
    const c = await centro();
    const [f] = await photon('/api/', { q: `${limpia}, ${dist}`, lat: c.lat, lon: c.lng, limit: 1, lang: 'default', location_bias_scale: 0.1, zoom: 13 });
    if (f) {
      const x = dePhoton(f, numero);
      const r = { punto: { lat: x.lat, lng: x.lng }, exacto: x.exacto };
      if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
      cache.set(clave, r);
      return r;
    }
  } catch (e) { console.warn('[direccion] Photon no respondió:', e.message); }
  for (const q of variantes(dir, dist)) {
    try { punto = await enFila(() => buscar(q)); } catch (e) { fallo = true; console.warn('[direccion] No se pudo buscar el punto:', e.message); break; }
    if (punto) { usada = q; break; }
  }
  // exacto = se encontró con el número de la casa; si no, el pin queda en la calle y la clienta lo ajusta
  const r = { punto, exacto: !!punto && /\d/.test(sinInterior(usada)) };
  if (!fallo) { if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value); cache.set(clave, r); }
  return r;
}

module.exports = { centro, deUnPunto, deUnaDireccion, sugerir, armar, variantes, dePhoton, limpiarConsulta };
