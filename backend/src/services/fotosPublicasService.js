// =============================================
// GIRL FIT - Fotos de la web pública servidas por dirección propia
// =============================================
// Las fotos de los productos, del carrusel, de las entrenadoras y de los espacios se guardan en la base (así entran en el respaldo diario), pero ya no
// viajan en base64 dentro del JSON de la web: cada foto tiene su dirección con la versión en el nombre (?v=,
// cambia cuando cambia la foto), y el navegador o la app la guardan en caché por un año. Una visita a la tienda
// descarga solo el JSON; las fotos, una sola vez.
const { pool } = require('../config/db');

const TIPOS = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,/; // nunca se sirve otra cosa (p. ej., HTML o SVG)
const MAX_FOTOS_PRODUCTO = 8;

function decodificar(dataUrl) {
  const m = TIPOS.exec(String(dataUrl || ''));
  if (!m) return null;
  return { tipo: m[1] === 'image/jpg' ? 'image/jpeg' : m[1], datos: Buffer.from(String(dataUrl).slice(m[0].length), 'base64') };
}

// Lista de fotos de un producto: imagenes (JSON) si tiene; si no, la foto principal sola
function fotosDe(imagen, imagenes) {
  let lista = imagenes;
  if (typeof lista === 'string') { try { lista = JSON.parse(lista); } catch (e) { lista = []; } }
  if (!Array.isArray(lista)) lista = [];
  lista = lista.filter(f => typeof f === 'string' && f);
  if (!lista.length && imagen) lista = [imagen];
  return lista;
}

// Columnas para listar productos sin traer las fotos: cuántas tiene y su versión
const SQL_N_FOTOS = "IF(JSON_VALID(imagenes) AND JSON_LENGTH(imagenes) > 0, JSON_LENGTH(imagenes), imagen IS NOT NULL AND imagen <> '')";
const SQL_FOTOS_V = "LEFT(MD5(CONCAT_WS('|', imagen, imagenes)), 12)";
const COLUMNAS_PRODUCTO = `${SQL_N_FOTOS} AS n_fotos, ${SQL_FOTOS_V} AS fotos_v`;

function urlsProducto(base, { id, n_fotos, fotos_v }) {
  const n = Math.min(Number(n_fotos) || 0, MAX_FOTOS_PRODUCTO);
  return Array.from({ length: n }, (_, i) => `${base}/api/publico/productos/${id}/foto/${i}?v=${fotos_v}`);
}

async function fotoProducto(id, n) {
  const [[p]] = await pool.query("SELECT imagen, imagenes FROM productos WHERE id = ? AND estado = 'Activo'", [id]);
  return p ? decodificar(fotosDe(p.imagen, p.imagenes)[n]) : null;
}

// Panel: también las de productos inactivos (no las de los eliminados)
async function fotoProductoPanel(id, n) {
  const [[p]] = await pool.query("SELECT imagen, imagenes FROM productos WHERE id = ? AND estado <> 'Eliminado'", [id]);
  return p ? decodificar(fotosDe(p.imagen, p.imagenes)[n]) : null;
}

// Al guardar desde el panel llegan las fotos que el producto ya tenía como su dirección (/api/productos/:id/foto/:n):
// se cambian por la foto guardada. Una dirección de otro producto o que ya no existe se rechaza (null).
const DIRECCION_FOTO = /^\/api\/(?:publico\/)?productos\/(\d+)\/foto\/(\d+)(?:\?v=[0-9a-f]{0,32})?$/;
function resolverFotos(lista, id, guardadas) {
  return lista.map(f => {
    const m = DIRECCION_FOTO.exec(String(f));
    if (!m) return f;
    return Number(m[1]) === Number(id) ? guardadas[Number(m[2])] || null : null;
  });
}

async function fotoCarrusel(id) {
  const [[d]] = await pool.query("SELECT foto FROM carrusel_inicio WHERE id = ? AND estado = 'Activo'", [id]);
  return d ? decodificar(d.foto) : null;
}

async function fotoEntrenadora(id) {
  const [[e]] = await pool.query("SELECT foto FROM entrenadoras WHERE id = ? AND estado = 'Activo'", [id]);
  return e ? decodificar(e.foto) : null;
}

async function fotoEspacio(id, n) {
  const [[e]] = await pool.query("SELECT fotos FROM espacios WHERE id = ? AND estado = 'Activo'", [id]);
  return e ? decodificar(fotosDe(null, e.fotos)[n]) : null;
}

// Dirección pública de una foto guardada en la base (entrenadoras y espacios). Las de /img/... (fotos de ejemplo del
// sistema) ya son archivos y se dejan igual. La versión sale del contenido: cambia si cambia la foto.
function urlFoto(ruta, foto) {
  if (!foto) return null;
  if (String(foto).startsWith('/img/')) return foto;
  const v = require('crypto').createHash('md5').update(String(foto)).digest('hex').slice(0, 12);
  return `${ruta}?v=${v}`;
}

// Manejador Express: /api/publico/productos/:id/foto/:n y /api/publico/carrusel/:id/foto
// privada: fotos del panel (con sesión): el navegador las guarda, pero ningún intermediario
function servir(buscar, { privada = false } = {}) {
  return async (req, res, next) => {
    try {
      const id = Number(req.params.id), n = Number(req.params.n || 0);
      if (!Number.isInteger(id) || id < 1 || !Number.isInteger(n) || n < 0 || n >= MAX_FOTOS_PRODUCTO) return res.status(404).end();
      const foto = await buscar(id, n);
      if (!foto) return res.status(404).end();
      res.set({ 'Content-Type': foto.tipo, 'Cache-Control': `${privada ? 'private' : 'public'}, max-age=31536000, immutable`, 'X-Content-Type-Options': 'nosniff' });
      res.send(foto.datos);
    } catch (e) { next(e); }
  };
}

// Dirección base para la app del celular, que no está en el mismo sitio que el servidor (la web usa la misma).
// WEB_URL_PUBLICA manda si está en el .env. Si no, la del pedido; por un nombre de dominio (el túnel, p. ej.
// *.ts.net) siempre es https, aunque el túnel no avise el protocolo: el celular no abre fotos por http.
function baseDe(req) {
  if (process.env.WEB_URL_PUBLICA) return process.env.WEB_URL_PUBLICA.replace(/\/+$/, '');
  const host = String(req.get('host') || '');
  const local = /^(localhost|127\.|\[?::1\]?|\d+\.\d+\.\d+\.\d+)(:\d+)?$/.test(host);
  return `${local ? req.protocol : 'https'}://${host}`;
}

module.exports = {
  COLUMNAS_PRODUCTO, SQL_N_FOTOS, SQL_FOTOS_V, urlsProducto, fotosDe, decodificar, baseDe, urlFoto, MAX_FOTOS_PRODUCTO,
  resolverFotos, DIRECCION_FOTO,
  servirProducto: servir(fotoProducto), servirCarrusel: servir(fotoCarrusel),
  servirProductoPanel: servir(fotoProductoPanel, { privada: true }),
  servirEntrenadora: servir(fotoEntrenadora), servirEspacio: servir(fotoEspacio)
};
