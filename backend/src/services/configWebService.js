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
// El activo se guarda en config_web.json (logo_activo); un logo puesto antes de eso se reconoce comparando el archivo
// con logo.png (antes se copiaba tal cual). activo = null si no es de la galería.
function logoActivoAntiguo(logos) {
  if (!fs.existsSync(LOGO_ACTIVO)) return null;
  const actual = fs.readFileSync(LOGO_ACTIVO);
  return logos.find(f => {
    const ruta = path.join(LOGOS_DIR, f);
    return fs.statSync(ruta).size === actual.length && fs.readFileSync(ruta).equals(actual);
  }) || null;
}
function listarLogos() {
  const logos = fs.readdirSync(LOGOS_DIR).filter(f => /\.(png|jpe?g)$/i.test(f));
  const guardado = leer().logo_activo;
  const activo = guardado && logos.includes(guardado) ? guardado : logoActivoAntiguo(logos);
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

// Versiones livianas del logo activo (el original queda en la galería). Con paleta de colores un logo pesa 20–50 KB en
// vez de 300–700 KB, que tardaban más que una foto en bajar en cada página.
//   panel (logo.png): hasta 512 px por lado (se muestra a ~150 px)
//   web y correos (logo-web.png): sin los bordes vacíos y 240 px de alto (se muestra a 80 px como máximo)
const PNG_LIVIANO = { compressionLevel: 9, palette: true, quality: 90 };
async function versionesLivianas(origen) {
  const sharp = require('sharp');
  const panel = await sharp(origen).resize({ width: 512, height: 512, fit: 'inside', withoutEnlargement: true }).png(PNG_LIVIANO).toBuffer();
  const web = await sharp(origen).trim({ threshold: 20 }).resize({ height: 240, withoutEnlargement: true }).png(PNG_LIVIANO).toBuffer();
  return { panel, web };
}

// Activa un logo de la galería en el panel, la página web y los correos (por ejemplo, uno navideño)
async function activarLogo(nombre) {
  const origen = rutaLogo(nombre);
  if (!fs.existsSync(origen)) throw new AppError('Archivo no encontrado', 404);
  const { panel, web } = await versionesLivianas(origen).catch(() => { throw new AppError('No se pudo procesar la imagen del logo.'); });
  fs.writeFileSync(LOGO_ACTIVO, panel);
  fs.writeFileSync(LOGO_WEB, web);
  escribir({ ...leer(), logo_activo: path.basename(origen), logo_version: Date.now() });
  require('./emailService').reiniciarLogo();
}

// Un logo activo de antes (copiado tal cual, pesado) se aliviana solo al arrancar el servidor. Se recuerda cuál era
// de la galería antes de cambiar el archivo, para que siga marcado "En uso".
const LOGO_PESADO = 150 * 1024;
async function alivianarLogoActivo() {
  if (!fs.existsSync(LOGO_ACTIVO) || fs.statSync(LOGO_ACTIVO).size <= LOGO_PESADO) return;
  const nombre = leer().logo_activo || logoActivoAntiguo(fs.readdirSync(LOGOS_DIR).filter(f => /\.(png|jpe?g)$/i.test(f)));
  if (nombre && fs.existsSync(rutaLogo(nombre))) return activarLogo(nombre);
  const { panel, web } = await versionesLivianas(fs.readFileSync(LOGO_ACTIVO)); // no es de la galería: desde sí mismo
  fs.writeFileSync(LOGO_ACTIVO, panel);
  fs.writeFileSync(LOGO_WEB, web);
  escribir({ ...leer(), logo_version: Date.now() });
  require('./emailService').reiniciarLogo();
}
setImmediate(() => alivianarLogoActivo().catch(e => console.error('[logo] No se pudo alivianar el logo activo:', e.message)));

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
// nombre_comercial: el nombre que ve la gente (web, app, correos, PDF); ciudad: donde está el gimnasio (web y buscadores).
// Si se guardaron los datos antes de que existieran, quedan los de este gimnasio.
// publico: 'mujeres' (solo mujeres) o 'mixto'. Cambia los textos que dicen "solo para mujeres" (web, términos, PDF).
const MARCA_POR_DEFECTO = { nombre_comercial: 'GIRL FIT', ciudad: 'Chiclayo', publico: 'mujeres' };
const EMPRESA_EJEMPLO = { ...MARCA_POR_DEFECTO, razon_social: 'GIRL FIT S.A.C.', ruc: '20600000001', direccion: 'Av. Ejemplo 123, Miraflores, Lima', telefono: '+51 900 000 000', correo: 'hola@girlfit.com' };

function leerEmpresa() {
  const e = leer().empresa;
  return e && e.ruc ? { ...EMPRESA_EJEMPLO, ...e, ejemplo: false } : { ...EMPRESA_EJEMPLO, ejemplo: true };
}

function guardarEmpresa(d = {}) {
  const validar = require('../utils/validar');
  const ruc = String(d.ruc || '').trim();
  if (!/^(10|15|17|20)\d{9}$/.test(ruc)) throw new AppError('El RUC debe tener 11 dígitos y empezar con 10, 15, 17 o 20.');
  const actual = leerEmpresa(); // si no llegan el nombre o la ciudad, se conservan los que había
  const empresa = {
    nombre_comercial: validar.textoLibre(d.nombre_comercial ?? actual.nombre_comercial, { campo: 'El nombre del gimnasio', obligatorio: true, max: 40, real: true, min: 2 }),
    publico: (d.publico ?? actual.publico) === 'mixto' ? 'mixto' : 'mujeres',
    ciudad: validar.textoLibre(d.ciudad ?? actual.ciudad, { campo: 'La ciudad', obligatorio: true, max: 60, real: true, min: 3 }),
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

// ---------- Comprobantes (Configuración → Comprobantes) ----------
// nota_serie: letras de la nota de venta interna ("NV" -> NV-000123; el número es el del pago).
// boleta: boletas electrónicas SUNAT (modo, desde, series, primer número, IGV). Mientras no se guarden aquí se usan
// las del .env (FACTURACION_*). El proveedor y su token siguen solo en el .env (son claves secretas).
const NOTA_SERIE = /^[A-Z][A-Z0-9]{0,3}$/;
const SERIE_BOLETA = /^B[A-Z0-9]{3}$/;
const SERIE_FACTURA = /^F[A-Z0-9]{3}$/;
const MODOS_BOLETA = ['desactivado', 'pruebas', 'produccion'];

function leerComprobantes() {
  const c = leer().comprobantes || {};
  return { nota_serie: c.nota_serie || 'NV', boleta: c.boleta || null };
}

// Número de la nota de venta de un pago (inscripción, renovación, venta, pago web...)
const numeroNotaVenta = (pagoId) => `${leerComprobantes().nota_serie}-${String(pagoId).padStart(6, '0')}`;

function guardarComprobantes(d = {}) {
  const nota_serie = String(d.nota_serie || '').trim().toUpperCase();
  if (!NOTA_SERIE.test(nota_serie)) throw new AppError('La serie de la nota de venta debe tener de 1 a 4 letras o números y empezar con una letra (por ejemplo NV).');
  const b = d.boleta || {};
  const modo = String(b.modo || 'desactivado');
  if (!MODOS_BOLETA.includes(modo)) throw new AppError('Elige si las boletas electrónicas están apagadas, en pruebas o en producción.');
  const boleta = {
    modo,
    desde: String(b.desde || '').trim(),
    serie_boleta: String(b.serie_boleta || 'B001').trim().toUpperCase(),
    serie_nota: String(b.serie_nota || 'BC01').trim().toUpperCase(),
    primer_numero: Number(b.primer_numero ?? 1),
    igv: Number(b.igv ?? 18),
    // automatica: cada pago cobrado lleva su boleta. a_pedido: queda la nota de venta y recepción la canjea por
    // boleta o factura cuando la clienta la pide (hasta dias_canje días después, dentro del mismo mes).
    emision: b.emision === 'automatica' ? 'automatica' : 'a_pedido',
    facturas: b.facturas === true, // en el Nuevo RUS no se pueden emitir facturas
    serie_factura: String(b.serie_factura || 'F001').trim().toUpperCase(),
    serie_nota_factura: String(b.serie_nota_factura || 'FC01').trim().toUpperCase(),
    dias_canje: Number(b.dias_canje ?? 7)
  };
  if (modo !== 'desactivado') {
    if (!require('../utils/constantes').FECHA.test(boleta.desde)) throw new AppError('Indica desde qué fecha se emiten las boletas.');
    if (!SERIE_BOLETA.test(boleta.serie_boleta) || !SERIE_BOLETA.test(boleta.serie_nota)) throw new AppError('Las series deben tener 4 caracteres y empezar con B (por ejemplo B001 y BC01).');
    // La nota de crédito puede usar la misma serie que su boleta o factura: SUNAT numera cada tipo por separado
    if (boleta.facturas) {
      if (!SERIE_FACTURA.test(boleta.serie_factura) || !SERIE_FACTURA.test(boleta.serie_nota_factura)) throw new AppError('Las series de facturas deben tener 4 caracteres y empezar con F (por ejemplo F001 y FC01).');
    }
  }
  if (!Number.isInteger(boleta.dias_canje) || boleta.dias_canje < 1 || boleta.dias_canje > 31) throw new AppError('Los días para canjear una nota de venta deben ser de 1 a 31.');
  if (!Number.isInteger(boleta.primer_numero) || boleta.primer_numero < 1 || boleta.primer_numero > 99999999) throw new AppError('El primer número de boleta debe ser un número entero desde 1.');
  if (![0, 18].includes(boleta.igv)) throw new AppError('El IGV debe ser 18 % (gravado) o 0 % (exonerado).');
  escribir({ ...leer(), comprobantes: { nota_serie, boleta } });
  return leerComprobantes();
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

module.exports = { guardarAjustes, archivoLogo, listarLogos, subirLogo, activarLogo, alivianarLogoActivo, eliminarLogo, leer, guardar, guardarAjuste, listarVideos, subirVideo, elegirVideos, eliminarVideo, leerEmpresa, guardarEmpresa, leerComprobantes, guardarComprobantes, numeroNotaVenta };
