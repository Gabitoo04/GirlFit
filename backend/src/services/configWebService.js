// =============================================
// GIRL FIT - Logos y configuración de la página web (archivos en disco)
// =============================================
const fs = require('fs');
const path = require('path');
const { AppError } = require('../utils/errores');
const { esImagenReal } = require('../utils/imagen');

// Carpeta de imágenes del sistema (las pruebas usan una temporal con LOGOS_IMG_DIR: no tocan los logos reales)
const IMG_DIR = process.env.LOGOS_IMG_DIR || path.join(__dirname, '../../../frontend/compartido/img');
const LOGOS_DIR = path.join(IMG_DIR, 'logos');
const LOGO_ACTIVO = path.join(IMG_DIR, 'logo.png');
// Versión para la web y los correos: sin los bordes vacíos (si no, se ve chiquito en el menú). Se genera al
// activar un logo; mientras no se active ninguno, es el logo recortado original de la web.
const LOGO_WEB = path.join(IMG_DIR, 'logo-web.png');
const LOGO_WEB_ORIGINAL = path.join(__dirname, '../../../frontend/web/assets/logo-recortado.png');
fs.mkdirSync(IMG_DIR, { recursive: true });
if (!fs.existsSync(LOGO_WEB) && fs.existsSync(LOGO_WEB_ORIGINAL)) fs.copyFileSync(LOGO_WEB_ORIGINAL, LOGO_WEB);
// Las pruebas automáticas apuntan estas rutas a una carpeta temporal (no tocan la configuración real)
const CONFIG_FILE = process.env.CONFIG_WEB_FILE || path.join(__dirname, '../config/config_web.json');
// yape_numero / yape_titular: a dónde yapean las socias un pago pendiente (la app lo muestra al subir el comprobante)
const CAMPOS = ['whatsapp', 'instagram', 'tiktok', 'facebook', 'telefono', 'correo', 'yape_numero', 'yape_titular'];
const MAX_LOGO = 3 * 1024 * 1024;

fs.mkdirSync(LOGOS_DIR, { recursive: true });

// Archivo del logo activo: 'logo.png' (panel) o 'logo-web.png' (web y correos); si falta, el original
const LOGO_PANEL_ORIGINAL = path.join(__dirname, '../../../frontend/web/assets/logo.png');
function archivoLogo(nombre) {
  const web = nombre === 'logo-web.png';
  const activo = web ? LOGO_WEB : LOGO_ACTIVO;
  return fs.existsSync(activo) ? activo : (web ? LOGO_WEB_ORIGINAL : LOGO_PANEL_ORIGINAL);
}
// Solo el nombre del archivo: evita rutas como ../../app.js
const rutaLogo = (nombre) => path.join(LOGOS_DIR, path.basename(String(nombre || '')));

// Galería de logos, cuál está en uso y su versión (para que la vista previa no muestre el anterior guardado).
// El activo se reconoce comparando el archivo con logo.png (activarLogo lo copia tal cual): así funciona también con
// el logo que ya estaba puesto antes de esta función, sin guardar nada aparte. activo = null si no es de la galería.
function listarLogos() {
  const logos = fs.readdirSync(LOGOS_DIR).filter(f => /\.(png|jpe?g)$/i.test(f));
  let activo = null;
  if (fs.existsSync(LOGO_ACTIVO)) {
    const actual = fs.readFileSync(LOGO_ACTIVO);
    activo = logos.find(f => {
      const ruta = path.join(LOGOS_DIR, f);
      return fs.statSync(ruta).size === actual.length && fs.readFileSync(ruta).equals(actual);
    }) || null;
  }
  const version = leer().logo_version || (fs.existsSync(LOGO_ACTIVO) ? Math.round(fs.statSync(LOGO_ACTIVO).mtimeMs) : 0);
  return { logos, activo, version };
}

function subirLogo(base64) {
  const m = String(base64 || '').match(/^data:image\/(png|jpe?g|webp|gif);base64,(.+)$/);
  if (!m || !esImagenReal(base64)) throw new AppError('El logo debe ser una imagen (PNG, JPG, WEBP o GIF).');
  const datos = Buffer.from(m[2], 'base64');
  if (datos.length > MAX_LOGO) throw new AppError('El logo es muy pesado (máximo 3 MB).');
  const nombre = `logo_${Date.now()}.png`;
  fs.writeFileSync(path.join(LOGOS_DIR, nombre), datos);
  return nombre;
}

// Activa un logo de la galería en el panel, la página web y los correos (por ejemplo, uno navideño)
async function activarLogo(nombre) {
  const origen = rutaLogo(nombre);
  if (!fs.existsSync(origen)) throw new AppError('Archivo no encontrado', 404);
  const web = await require('sharp')(origen).trim({ threshold: 20 }).resize({ width: 600, withoutEnlargement: true }).png({ compressionLevel: 9 }).toBuffer()
    .catch(() => { throw new AppError('No se pudo procesar la imagen del logo.'); });
  fs.copyFileSync(origen, LOGO_ACTIVO);
  fs.writeFileSync(LOGO_WEB, web);
  escribir({ ...leer(), logo_version: Date.now() });
  require('./emailService').reiniciarLogo();
}

function eliminarLogo(nombre) {
  const origen = rutaLogo(nombre);
  if (fs.existsSync(origen)) fs.unlinkSync(origen);
}

function leer() {
  return fs.existsSync(CONFIG_FILE) ? JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) : {};
}
const escribir = (config) => fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));

// Solo guarda los campos conocidos (texto corto), no lo que el navegador quiera enviar.
// Conserva lo demás del archivo (por ejemplo, los videos del inicio).
function guardar(datos) {
  const limpio = {};
  for (const c of CAMPOS) limpio[c] = String((datos || {})[c] || '').trim().slice(0, 300);
  limpio.yape_numero = limpio.yape_numero.replace(/[\s-]/g, '');
  if (limpio.yape_numero && !/^9\d{8}$/.test(limpio.yape_numero)) throw new AppError('El número de Yape debe tener 9 dígitos y empezar con 9.');
  limpio.yape_titular = limpio.yape_titular.slice(0, 80);
  escribir({ ...leer(), ...limpio });
  return limpio;
}

// Ajustes de la web que no son texto (solo los conocidos; el resto del archivo se conserva)
const AJUSTES = { carrusel_ofertas: 'boolean' };
function guardarAjuste(clave, valor) {
  if (AJUSTES[clave] !== typeof valor) throw new AppError('Ajuste inválido.');
  escribir({ ...leer(), [clave]: valor });
}
// Varios ajustes ya validados por su servicio (por ejemplo, el aforo)
function guardarAjustes(valores) {
  escribir({ ...leer(), ...valores });
}

// ---------- Datos del negocio (razón social, RUC...) ----------
// Salen en los términos, la política de privacidad, los PDF y el Libro de Reclamaciones.
// Mientras no se configuren se usan datos de ejemplo (la web lo indica).
const EMPRESA_EJEMPLO = { razon_social: 'GIRL FIT S.A.C.', ruc: '20600000001', direccion: 'Av. Ejemplo 123, Miraflores, Lima', telefono: '+51 900 000 000', correo: 'hola@girlfit.com' };

function leerEmpresa() {
  const e = leer().empresa;
  return e && e.ruc ? { ...EMPRESA_EJEMPLO, ...e, ejemplo: false } : { ...EMPRESA_EJEMPLO, ejemplo: true };
}

function guardarEmpresa(d = {}) {
  const validar = require('../utils/validar');
  const ruc = String(d.ruc || '').trim();
  if (!/^(10|15|17|20)\d{9}$/.test(ruc)) throw new AppError('El RUC debe tener 11 dígitos y empezar con 10, 15, 17 o 20.');
  const empresa = {
    razon_social: validar.textoLibre(d.razon_social, { campo: 'La razón social', obligatorio: true, max: 150, real: true, min: 3 }),
    ruc,
    direccion: validar.textoLibre(d.direccion, { campo: 'La dirección', obligatorio: true, max: 255, real: true, min: 5 }),
    telefono: validar.textoLibre(d.telefono, { campo: 'El teléfono', obligatorio: true, max: 30 }),
    correo: validar.correo(d.correo, { campo: 'El correo', obligatorio: true })
  };
  if (empresa.razon_social.length < 3) throw new AppError('La razón social es muy corta.');
  if (!/^[+\d][\d\s-]{5,}$/.test(empresa.telefono)) throw new AppError('El teléfono solo puede tener números, espacios, guiones y +.');
  escribir({ ...leer(), empresa });
  return { ...empresa, ejemplo: false };
}

// ---------- Videos del inicio de la web ----------
// Archivos en frontend/web/assets/videos (no van en Git). config_web.json -> videos_inicio: los que se
// muestran, en orden (si son varios se reproducen uno tras otro).
const VIDEOS_DIR = process.env.VIDEOS_INICIO_DIR || path.join(__dirname, '../../../frontend/web/assets/videos');
const MAX_VIDEO = 40 * 1024 * 1024;
fs.mkdirSync(VIDEOS_DIR, { recursive: true });
const rutaVideo = (nombre) => path.join(VIDEOS_DIR, path.basename(String(nombre || '')));
const esVideo = (f) => /^video_\d+\.(mp4|webm)$/.test(f);

function listarVideos() {
  const activos = leer().videos_inicio || [];
  return fs.readdirSync(VIDEOS_DIR).filter(esVideo).sort().map(archivo => ({
    archivo,
    url: `/paginaweb/assets/videos/${archivo}`,
    mb: Math.round(fs.statSync(rutaVideo(archivo)).size / 1024 / 102.4) / 10,
    activo: activos.includes(archivo)
  }));
}

// Se revisa el contenido (no solo el tipo que dice el navegador): MP4 lleva "ftyp" en el byte 4; WEBM empieza con 1A 45 DF A3
function subirVideo(datos) {
  if (!Buffer.isBuffer(datos) || !datos.length) throw new AppError('No llegó ningún video.');
  if (datos.length > MAX_VIDEO) throw new AppError('El video es muy pesado (máximo 40 MB).');
  const ext = datos.subarray(4, 8).toString('latin1') === 'ftyp' ? 'mp4'
    : datos.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) ? 'webm' : null;
  if (!ext) throw new AppError('El archivo debe ser un video MP4 o WEBM.');
  const archivo = `video_${Date.now()}.${ext}`;
  fs.writeFileSync(rutaVideo(archivo), datos);
  return archivo;
}

// archivos: los que se muestran en el inicio, en ese orden ([] = sin video, se ve la foto)
function elegirVideos(archivos) {
  if (!Array.isArray(archivos)) throw new AppError('Lista de videos inválida.');
  const lista = [...new Set(archivos.map(a => path.basename(String(a))))];
  if (lista.some(a => !esVideo(a) || !fs.existsSync(rutaVideo(a)))) throw new AppError('Alguno de los videos ya no existe.');
  escribir({ ...leer(), videos_inicio: lista });
  return lista;
}

function eliminarVideo(nombre) {
  const archivo = path.basename(String(nombre || ''));
  if (!esVideo(archivo)) throw new AppError('Archivo no encontrado', 404);
  if (fs.existsSync(rutaVideo(archivo))) fs.unlinkSync(rutaVideo(archivo));
  const config = leer();
  if (Array.isArray(config.videos_inicio)) escribir({ ...config, videos_inicio: config.videos_inicio.filter(a => a !== archivo) });
}

module.exports = { guardarAjustes, archivoLogo, listarLogos, subirLogo, activarLogo, eliminarLogo, leer, guardar, guardarAjuste, listarVideos, subirVideo, elegirVideos, eliminarVideo, leerEmpresa, guardarEmpresa };
