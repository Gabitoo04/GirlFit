require('dotenv').config({ quiet: true, path: require('path').resolve(__dirname, '../.env') });
const express = require('express');
const session = require('express-session');
const path = require('path');

const app = express();
// La IP real que manda un intermediario (X-Forwarded-For) solo se cree si la conexión viene de esta misma laptop, que
// es por donde entra el túnel (Tailscale). Con "1" cualquiera en el wifi podía inventarse la IP: saltarse los límites
// por IP o decir 127.0.0.1 y pasar por la laptop del gimnasio (que siempre tiene acceso al panel).
app.set('trust proxy', 'loopback');

// Compresión de las respuestas (Brotli si el navegador lo acepta; si no, gzip): JavaScript, CSS, HTML y JSON pesan
// entre 3 y 5 veces menos, lo que se nota en celulares con datos y por el túnel. Solo tipos de texto: las fotos,
// el APK y los PDF ya vienen comprimidos. Brotli en calidad 4: casi tan chico como el máximo y mucho más rápido.
const compression = require('compression');
const zlib = require('zlib');
app.use(compression({ brotli: { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } } }));

// Cabeceras de seguridad estándar (clickjacking, rastreo de tipos, referer, etc.).
// COOP permite ventanas emergentes (validación bancaria de Mercado Pago).
const helmet = require('helmet');
app.use(helmet({
  contentSecurityPolicy: false, // se aplica abajo, distinta para el sistema y para la página web
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
  crossOriginResourcePolicy: { policy: 'same-site' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' } // Mercado Pago valida el origen del pago
}));

// Content-Security-Policy del sistema interno: solo scripts propios y de los CDN usados, sin código en
// línea (ni <script> ni onclick): aunque alguien lograra inyectar HTML, el navegador no lo ejecuta.
// Los botones usan data-on-click (ver common.js). Estilos en línea permitidos (SweetAlert2 y Bootstrap los usan).
const CDN = ['https://cdn.jsdelivr.net', 'https://cdnjs.cloudflare.com'];
const cspSistema = helmet.contentSecurityPolicy({
  useDefaults: false,
  directives: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'", ...CDN],
    scriptSrcAttr: ["'none'"],
    styleSrc: ["'self'", "'unsafe-inline'", ...CDN, 'https://fonts.googleapis.com'],
    fontSrc: ["'self'", 'data:', ...CDN, 'https://fonts.gstatic.com'],
    imgSrc: ["'self'", 'data:', 'blob:', 'https://*.tile.openstreetmap.org'], // mapas del delivery (OpenStreetMap)
    connectSrc: ["'self'"], // incluye el WebSocket de asistencia facial (mismo servidor)
    mediaSrc: ["'self'", 'blob:'],
    objectSrc: ["'none'"],
    baseUri: ["'self'"],
    formAction: ["'self'"],
    frameAncestors: ["'self'"]
  }
});
// Página web pública: lo mismo, más Mercado Pago (SDK, campos seguros en iframes y su API) y los mapas de Locales.
// Sin código en línea: cada página lleva un número al azar distinto en cada visita (nonce) en sus <script>, y
// 'strict-dynamic' deja correr lo que esos scripts cargan (el SDK de Mercado Pago inserta un script suyo distinto en
// cada carga, la huella antifraude). Un <script> inyectado por un atacante no conoce el nonce y no se ejecuta.
// 'self', los CDN y Mercado Pago quedan para navegadores antiguos que no entienden 'strict-dynamic'.
const crypto = require('crypto');
const nonceDe = (res) => res.locals.cspNonce || (res.locals.cspNonce = crypto.randomBytes(16).toString('base64'));
const MP = ['https://*.mercadopago.com', 'https://*.mercadolibre.com', 'https://*.mercadolivre.com', 'https://*.mlstatic.com']; // mercadolivre: huella antifraude
const cspWeb = helmet.contentSecurityPolicy({
  useDefaults: false,
  directives: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'", (req, res) => `'nonce-${nonceDe(res)}'`, "'strict-dynamic'", ...CDN, ...MP],
    scriptSrcAttr: ["'none'"],
    styleSrc: ["'self'", "'unsafe-inline'", ...CDN, 'https://fonts.googleapis.com'],
    fontSrc: ["'self'", 'data:', ...CDN, 'https://fonts.gstatic.com', ...MP],
    imgSrc: ["'self'", 'data:', 'blob:', ...CDN, 'https://*.tile.openstreetmap.org', ...MP],
    connectSrc: ["'self'", ...MP],
    frameSrc: ["'self'", ...MP], // 'self': la URL fija /web muestra las páginas dentro de un marco
    objectSrc: ["'none'"],
    baseUri: ["'self'"],
    formAction: ["'self'"],
    frameAncestors: ["'self'"]
  }
});
app.use((req, res, next) => (req.path.startsWith('/paginaweb') || req.path.startsWith('/app') || req.path === '/trabaja-con-nosotros' ? cspWeb : cspSistema)(req, res, next));

// Variables obligatorias (incluida SESSION_SECRET: sin clave por defecto, nadie puede falsificar sesiones)
const avisosEnv = require('./config/verificarEnv').verificarEnv();
app.set('avisosEnv', avisosEnv);

// Sesiones guardadas en MySQL (tabla "sessions", se crea sola): sobreviven a reinicios del servidor
// y no crecen sin límite en memoria como el almacén por defecto. Usa las mismas conexiones que el resto
// del sistema (config/db.js) en vez de abrir otro grupo aparte.
const MySQLStore = require('express-mysql-session')(session);
const DOS_HORAS = 1000 * 60 * 60 * 2;
const sessionStore = new MySQLStore({
  createDatabaseTable: true,
  clearExpired: true,
  checkExpirationInterval: 15 * 60 * 1000,
  expiration: DOS_HORAS
}, require('./config/db').pool);
app.set('sessionStore', sessionStore);

const sessionMiddleware = session({
  name: 'girlfit.sid',
  secret: process.env.SESSION_SECRET,
  store: sessionStore,
  resave: false,
  saveUninitialized: false,
  cookie: {
    maxAge: DOS_HORAS,
    httpOnly: true,             // JavaScript de la página no puede leer la cookie
    sameSite: 'lax',            // no se envía desde formularios de otros sitios
    secure: 'auto'              // solo por HTTPS cuando la conexión es HTTPS
  }
});
app.use(sessionMiddleware);

// Defensa extra contra CSRF (además de la cookie SameSite=Lax): un cambio en la API (POST, PUT, DELETE) que llega con
// la cabecera Origin de OTRO sitio web se rechaza. Sin Origin (la app del celular, el aviso de Mercado Pago de servidor
// a servidor, las pruebas) se deja pasar; desde la propia web el Origin es el mismo dominio.
app.use('/api', (req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
  const origen = req.get('origin');
  if (!origen) return next(); // "null" (iframe aislado de otro sitio) también se rechaza
  try { if (new URL(origen).host === req.get('host')) return next(); } catch (e) { /* Origin mal formado */ }
  return res.status(403).json({ error: 'Origen no permitido.' });
});
// Sesión del personal desactivado o con la contraseña cambiada: se cierra en su siguiente petición
app.use(require('./middlewares/sesionVigente').middleware);
// Tamaño máximo de los datos que llegan (JSON y formularios). Va después de la sesión para saber quién los envía.
app.use(require('./middlewares/limiteDatos'));
// El panel del personal solo en la laptop del gimnasio o en equipos autorizados (la web y Mi cuenta son públicas)
require('./middlewares/equiposAutorizados').instalar(app);
app.set('sessionMiddleware', sessionMiddleware); // El WebSocket de asistencia facial usa la misma sesión

// URL fija (pedido del docente): la barra del navegador muestra siempre /dashboard en el sistema y /web en la
// página web. El panel del personal es una sola página en React (frontend/panel-react, compilado con
// "npm run build:panel"): cualquier pantalla del sistema (/clientes, /pagos...) entrega esa página, que abre el
// módulo pedido y deja la URL en /dashboard. La página web, si se abre directamente en la pestaña
// (Sec-Fetch-Dest: document), va dentro de frontend/compartido/marco.html para dejar su URL fija en /web.
// URL_FIJA=false desactiva el marco de la web (pruebas).
const fs = require('fs');
const MARCO = path.join(__dirname, '../../frontend/compartido/marco.html');
// Páginas HTML de la web: cada archivo se lee una vez y se vuelve a leer solo si cambió (por su fecha). Al entregarlas
// se completa __URL_PUBLICA__ (tarjeta para compartir) y cada <script> recibe el nonce de la CSP de esta respuesta.
const htmlGuardados = new Map();
function leerHtml(archivo) {
  const fecha = fs.statSync(archivo).mtimeMs;
  let g = htmlGuardados.get(archivo);
  if (!g || g.fecha !== fecha) { g = { fecha, html: fs.readFileSync(archivo, 'utf8') }; htmlGuardados.set(archivo, g); }
  return g.html;
}
function enviarHtmlWeb(req, res, html) {
  const nonce = nonceDe(res);
  res.type('html').send(versionarRecursos(completarMarca(html.replaceAll('__URL_PUBLICA__', basePublica(req)))).replace(/<script\b/gi, `<script nonce="${nonce}"`));
}
// Nombre del gimnasio y ciudad (Configuración → Datos del gimnasio): las páginas traen __MARCA__, __CIUDAD__ y __ANIO__,
// y una etiqueta <meta name="gf-marca"> de donde el código de la página toma el nombre para sus propios textos.
function completarMarca(html) {
  const { marca, ciudad, soloMujeres } = require('./utils/marca');
  const mujeres = soloMujeres();
  const esc = (t) => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const m = esc(marca());
  const correo = esc(require('./services/configWebService').leerEmpresa().correo);
  return html.replaceAll('__MARCA__', m).replaceAll('__CIUDAD__', esc(ciudad())).replaceAll('__ANIO__', String(new Date().getFullYear()))
    .replaceAll('__CORREO__', correo)
    // Público del gimnasio (Datos del gimnasio): frases cortas y bloques <!--solo-mujeres-->…<!--mixto-->…
    .replaceAll('__LEMA__', mujeres ? 'Gimnasio solo para mujeres' : 'Gimnasio')
    .replaceAll('__LEMA_MIN__', mujeres ? 'gimnasio solo para mujeres' : 'gimnasio')
    .replace(/<!--solo-mujeres-->([\s\S]*?)<!--\/solo-mujeres-->/g, (t, dentro) => (mujeres ? dentro : ''))
    .replace(/<!--mixto-->([\s\S]*?)<!--\/mixto-->/g, (t, dentro) => (mujeres ? '' : dentro))
    // Trato: {{g:femenino|mixto}} (socia/socio, Bienvenida/Te damos la bienvenida...)
    .replace(/\{\{g:([^|}]*)\|([^}]*)\}\}/g, (t, femenino, mixto) => (mujeres ? femenino : mixto))
    .replace(/<head>/i, `<head>\n<meta name="gf-marca" content="${m}" data-publico="${mujeres ? 'mujeres' : 'mixto'}">`);
}
// Estilos y código propios de la web: cada <script src> y <link href> recibe ?v= según la fecha de su archivo, y con
// esa versión el navegador lo guarda un año sin volver a preguntar (antes revisaba los ~12 archivos en cada página,
// un viaje al servidor por archivo). Si un archivo cambia, su dirección cambia sola: no depende de subir el ?v= a mano.
const WEB_DIR = path.join(__dirname, '../../frontend/web');
const COMPARTIDO_JS = path.join(__dirname, '../../frontend/compartido/js');
const versionDe = (stat) => Math.round(stat.mtimeMs).toString(36);
function archivoDeRecurso(url) {
  if (/^\.\.\/(js|style)\//.test(url)) return path.join(WEB_DIR, url.slice(3)); // relativo a /paginaweb/pages/
  if (/^\/paginaweb\/(js|style)\//.test(url)) return path.join(WEB_DIR, url.slice('/paginaweb/'.length));
  if (url.startsWith('/js/')) return path.join(COMPARTIDO_JS, url.slice(4));
  return null;
}
function versionarRecursos(html) {
  return html.replace(/\b(src|href)="([^"?#]+\.(?:js|css))(?:\?[^"]*)?"/g, (todo, attr, url) => {
    const archivo = archivoDeRecurso(url);
    try { return archivo ? `${attr}="${url}?v=${versionDe(fs.statSync(archivo))}"` : todo; } catch (e) { return todo; }
  });
}
// Solo si el ?v= es el del archivo actual (lo puso versionarRecursos): un ?v= viejo escrito a mano, como el de un
// @import dentro de un CSS, sigue revisándose en cada visita y nunca deja una versión vieja guardada.
const opcionesRecursosWeb = {
  setHeaders: (res, archivo, stat) => {
    if (/\.(js|css)$/.test(archivo) && res.req.query.v === versionDe(stat)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  }
};
const PANEL_REACT = path.join(__dirname, '../../frontend/panel-react/dist');
const pantallas = new Set(require('./config/pantallasPanel'));
// Sin compilar, el panel no se puede mostrar: se explica cómo hacerlo en vez de una página en blanco
function enviarPanel(res, archivo) {
  const ruta = path.join(PANEL_REACT, archivo);
  if (!fs.existsSync(ruta)) return res.status(503).type('text').send('El panel no está compilado. En la carpeta del proyecto ejecuta: npm run build:panel');
  res.set('Cache-Control', 'no-store');
  return res.type('html').send(completarMarca(fs.readFileSync(ruta, 'utf8'))); // con el nombre del gimnasio
}
const { destinoPantalla } = require('./middlewares/authMiddleware');
app.use(async (req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  // Normalizada: en Windows "/CLIENTES" o "/clientes%2Ehtml" también abrirían el archivo
  let ruta = req.path;
  try { ruta = decodeURIComponent(ruta); } catch (e) { return res.status(400).end(); }
  const pantalla = ruta.toLowerCase().replace(/^\/+|\/+$/g, '').replace(/\.html$/, '');
  const esPantalla = pantallas.has(pantalla);
  const esWeb = req.path === '/web' || /^\/paginaweb\/pages\/[\w-]+\.html$/.test(req.path);
  if (!esPantalla && !esWeb) return next();
  try {
    if (esPantalla) {
      // Validación real (la URL fija es solo lo que se ve): sin sesión o sin permiso, la pantalla no se entrega
      const destino = await destinoPantalla(req, pantalla);
      if (destino) return res.redirect(destino);
      return enviarPanel(res, 'index.html'); // una pantalla protegida no se guarda en la caché del navegador
    }
    res.vary('Sec-Fetch-Dest'); // misma dirección, distinto contenido: que la caché del navegador no los mezcle
    if (process.env.URL_FIJA === 'false' || req.get('sec-fetch-dest') !== 'document') return next();
    res.set('Cache-Control', 'no-store');
    enviarHtmlWeb(req, res, leerHtml(MARCO));
  } catch (e) { next(e); }
});
app.get('/web', (req, res) => res.redirect('/paginaweb/pages/index.html')); // sin marco (navegadores antiguos)
// Archivos del panel React: llevan un código en el nombre que cambia en cada compilación, se guardan en caché un año
app.use('/panel-app', express.static(PANEL_REACT, { index: false, immutable: true, maxAge: '365d' }));

// App instalable (PWA): nombre, ícono y colores; el service worker va en la raíz para cubrir todo el sitio
const APP = path.join(__dirname, '../../frontend/panel-react/pwa');
app.get('/manifest.webmanifest', (req, res) => res.type('application/manifest+json').sendFile(path.join(APP, 'manifest.webmanifest')));
app.get('/sw.js', (req, res) => { res.set('Cache-Control', 'no-cache'); res.type('application/javascript').sendFile(path.join(APP, 'sw.js')); });

// App de las clientas (PWA y APK): "Mi cuenta" a pantalla completa, sin el menú ni el pie de la web. Es la misma
// página (frontend/web/pages/mi-cuenta.html) con su propio manifiesto y service worker (alcance /app/).
const APP_CLIENTAS = path.join(__dirname, '../../frontend/app-clientas');
const MI_CUENTA = path.join(__dirname, '../../frontend/web/pages/mi-cuenta.html');
app.get('/app', (req, res) => {
  // /app y /app/ son la misma ruta en Express: sin la barra final, se redirige (alcance del service worker: /app/)
  if (!req.originalUrl.split('?')[0].endsWith('/')) return res.redirect('/app/');
  res.set('Cache-Control', 'no-cache');
  enviarHtmlWeb(req, res, paginaApp());
});
// La página de /app se arma una vez y se guarda; solo se rehace si mi-cuenta.html cambió (leerHtml mira su fecha)
let appGuardada = { origen: '', html: '' };
function paginaApp() {
  const origen = leerHtml(MI_CUENTA);
  if (origen !== appGuardada.origen) {
    const html = origen
      .replace('<html lang="es">', '<html lang="es" class="modo-app">')
      .replace('<head>', `<head>
<base href="/paginaweb/pages/">
<link rel="manifest" href="/app/manifest.webmanifest">
<meta name="theme-color" content="#AD5577">
<link rel="apple-touch-icon" href="/img/app/girlfit-192.png">`);
    appGuardada = { origen, html };
  }
  return appGuardada.html;
}
// Íconos de la app: se pueden mostrar desde otros sitios (tiendas de apps). Ya no se abre a cualquier origen con
// Access-Control-Allow-Origin: *, que era para la app vieja de PWABuilder (la app ahora es nativa).
app.use('/img/app', (req, res, next) => { res.set('Cross-Origin-Resource-Policy', 'cross-origin'); next(); });
// Pago con tarjeta o Yape de la tienda de la app del celular (se abre en un WebView; CSP de la web por estar en /app)
app.get('/app/pago', (req, res) => { res.set('Cache-Control', 'no-cache'); enviarHtmlWeb(req, res, leerHtml(path.join(APP_CLIENTAS, 'pago.html'))); });
app.get('/app/pago.js', (req, res) => { res.set('Cache-Control', 'no-cache'); res.type('application/javascript').sendFile(path.join(APP_CLIENTAS, 'pago.js')); });
app.get('/app/manifest.webmanifest', (req, res) => res.type('application/manifest+json').sendFile(path.join(APP_CLIENTAS, 'manifest.webmanifest')));
app.get('/app/sw.js', (req, res) => { res.set('Cache-Control', 'no-cache'); res.type('application/javascript').sendFile(path.join(APP_CLIENTAS, 'sw.js')); });
// Descarga del APK (Android). El archivo vive fuera del proyecto (APK_ARCHIVO en el .env): así no se sube a GitHub
// junto con nada de la firma. Si no está configurado, la web no muestra el botón de descarga.
const apkDisponible = () => {
  try { const st = process.env.APK_ARCHIVO && fs.statSync(process.env.APK_ARCHIVO); return st && st.isFile() ? st : null; } catch (e) { return null; }
};
// Versión del APK publicado: la deja recibir-apk.sh en "<APK_ARCHIVO>.version". La app la compara con la suya para
// avisar "Hay una nueva versión" (frontend/app-movil/src/actualizacion.js).
const versionApk = () => {
  try { const v = fs.readFileSync(process.env.APK_ARCHIVO + '.version', 'utf8').trim(); return /^\d{1,3}\.\d{1,3}\.\d{1,4}$/.test(v) ? v : null; } catch (e) { return null; }
};
app.get('/api/publico/app', (req, res) => {
  const st = apkDisponible();
  res.set('Cache-Control', 'no-cache').json({ android: !!st, tamano_mb: st ? +(st.size / 1048576).toFixed(1) : null, version: st ? versionApk() : null, web: '/app/' });
});
app.get('/app/girlfit.apk', (req, res) => {
  if (!apkDisponible()) return res.status(404).type('text').send('La app todavía no está disponible para descargar.');
  res.set({ 'Content-Type': 'application/vnd.android.package-archive', 'Content-Disposition': 'attachment; filename="' + require('./utils/marca').marcaArchivo() + '.apk"', 'Cache-Control': 'no-cache' });
  res.sendFile(process.env.APK_ARCHIVO);
});
// APK (Trusted Web Activity): Android comprueba que la app y la web son del mismo dueño. APK_PAQUETE y
// APK_SHA256 (huella del certificado con que se firma el APK) van en el .env; sin ellos responde una lista vacía.
app.get('/.well-known/assetlinks.json', (req, res) => {
  const paquete = process.env.APK_PAQUETE, huellas = String(process.env.APK_SHA256 || '').split(',').map(h => h.trim()).filter(Boolean);
  res.json(paquete && huellas.length ? [{
    relation: ['delegate_permission/common.handle_all_urls'],
    target: { namespace: 'android_app', package_name: paquete, sha256_cert_fingerprints: huellas }
  }] : []);
});

// Servir archivos estáticos del frontend
// Logo activo (Gestión de Tienda → Logos): el del panel y su versión recortada para la web. Sin caché larga
// para que un logo nuevo (por ejemplo, el navideño) se vea al instante.
app.get(['/img/logo.png', '/img/logo-web.png'], (req, res) => {
  res.set('Cache-Control', 'no-cache');
  res.sendFile(require('./services/configWebService').archivoLogo(path.basename(req.path)));
});
// Ícono de la pestaña de la web (favicon): el logo activo achicado a 64 px (unos KB), en vez del logo completo de
// 1024 px (~700 KB) que se descargaba en cada página. Se arma en memoria y solo se rehace si cambia el logo activo.
let iconoLogo = { origen: '', fecha: 0, png: null };
app.get('/img/logo-icono.png', async (req, res, next) => {
  try {
    const origen = require('./services/configWebService').archivoLogo('logo.png');
    const fecha = fs.statSync(origen).mtimeMs;
    if (!iconoLogo.png || iconoLogo.origen !== origen || iconoLogo.fecha !== fecha) {
      const png = await require('sharp')(origen).resize(64, 64, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png({ compressionLevel: 9 }).toBuffer();
      iconoLogo = { origen, fecha, png };
    }
    res.set('Cache-Control', 'no-cache').type('png').send(iconoLogo.png);
  } catch (e) { next(e); }
});
// Ingreso y recuperar contraseña del personal (panel React: dist/acceso.html)
app.get(['/login', '/login.html', '/recuperar', '/recuperar.html'], (req, res) => enviarPanel(res, 'acceso.html'));
// Portal del repartidor (se abre con el QR del módulo Delivery en cualquier celular, sin ser equipo autorizado)
app.get(['/repartidor', '/repartidor/'], (req, res) => enviarPanel(res, 'repartidor.html'));
app.use('/js', express.static(COMPARTIDO_JS, opcionesRecursosWeb)); // scripts de la página web
app.use('/img', express.static(path.join(__dirname, '../../frontend/compartido/img')));
// Postulación de repartidores con su propia dirección (enlace del pie de la web), fuera del marco de /web
app.get('/trabaja-con-nosotros', (req, res, next) => {
  let html;
  try { html = leerHtml(path.join(PAGINAS_WEB, 'repartidores.html')); } catch (e) { return next(); }
  res.set('Cache-Control', 'no-cache');
  enviarHtmlWeb(req, res, html.replace('<head>', '<head>\n<base href="/paginaweb/pages/">'));
});
app.get('/paginaweb/pages/planes.html', (req, res) => res.redirect(301, '/paginaweb/pages/membresias.html')); // enlace antiguo
// Librerías de terceros servidas por el propio servidor (antes desde CDN externos): si la red o el CDN van lentos,
// la web y el panel ya no esperan por ellos. Son paquetes de npm (Dependabot avisa si alguno tiene un fallo) y solo
// se exponen sus carpetas de distribución. Caché de 7 días con ETag: tras actualizar un paquete se renueva sola.
const VENDOR = path.join(__dirname, '../node_modules');
const opcionesVendor = { maxAge: '7d', index: false, fallthrough: false };
app.use('/vendor/bootstrap', express.static(path.join(VENDOR, 'bootstrap/dist'), opcionesVendor));
app.use('/vendor/bootstrap-icons', express.static(path.join(VENDOR, 'bootstrap-icons/font'), opcionesVendor));
app.use('/vendor/fontawesome/css', express.static(path.join(VENDOR, '@fortawesome/fontawesome-free/css'), opcionesVendor));
app.use('/vendor/fontawesome/webfonts', express.static(path.join(VENDOR, '@fortawesome/fontawesome-free/webfonts'), opcionesVendor));
app.use('/vendor/sweetalert2', express.static(path.join(VENDOR, 'sweetalert2/dist'), opcionesVendor));
app.use('/vendor/leaflet', express.static(path.join(VENDOR, 'leaflet/dist'), opcionesVendor));

// Páginas de la web con su tarjeta para compartir (Open Graph): WhatsApp y Facebook exigen la dirección completa de la
// imagen y de la página, que depende de dónde corre el servidor (enviarHtmlWeb completa __URL_PUBLICA__). Todas pasan
// por aquí, no por express.static, para llevar el nonce de la CSP en sus <script>.
const PAGINAS_WEB = path.join(__dirname, '../../frontend/web/pages');
app.get(/^\/paginaweb\/pages\/[\w-]+\.html$/, (req, res, next) => {
  let html;
  try { html = leerHtml(path.join(PAGINAS_WEB, path.basename(req.path))); } catch (e) { return next(); }
  res.set('Cache-Control', 'no-cache');
  enviarHtmlWeb(req, res, html);
});
app.use('/paginaweb', express.static(WEB_DIR, opcionesRecursosWeb)); // la dirección sigue siendo /paginaweb

// Redireccionar al login si entra a la raíz directamente (como en túneles del celular)
// "Actividad" se reemplazó por "Auditoría" (misma bitácora, con filtros y verificación de pagos)
app.get(['/actividad', '/actividad.html'], (req, res) => res.redirect(301, '/auditoria'));

app.get('/', (req, res) => {
  res.redirect('/login');
});

// =============================================
// NUEVAS RUTAS (Arquitectura Limpia Total)
// =============================================
const authRoutes = require('./routes/panel/authRoutes');
const bitacoraRoutes = require('./routes/panel/bitacoraRoutes');
const usuarioRoutes = require('./routes/panel/usuarioRoutes');
const perfilesRoutes = require('./routes/panel/perfilesRoutes');
const clienteRoutes = require('./routes/panel/clienteRoutes');
const membresiasRoutes = require('./routes/panel/membresiasRoutes');
const catalogoRoutes = require('./routes/panel/catalogoRoutes');
const inscripcionRoutes = require('./routes/panel/inscripcionRoutes');
const pagosRoutes = require('./routes/panel/pagosRoutes');
const productosRoutes = require('./routes/panel/productosRoutes');
const ventaRoutes = require('./routes/panel/ventaRoutes');
const rutinasRoutes = require('./routes/panel/rutinasRoutes');
const asistenciaRoutes = require('./routes/panel/asistenciaRoutes');
const dashboardRoutes = require('./routes/panel/dashboardRoutes');
const configWebRoutes = require('./routes/panel/configWebRoutes');

// Permisos según perfil_opciones (los que el Admin configura en el módulo Perfiles).
// Los routers con permisos distintos por endpoint los validan internamente.
const { requireOpcion } = require('./middlewares/authMiddleware');

// Página web en tiempo real: los cambios que la web muestra se avisan por WebSocket (sockets/web.js)
app.use(require('./sockets/web').avisarCambiosWeb);
app.use(require('./middlewares/bitacoraGeneral')); // bitácora: todo cambio queda registrado (quién, qué y dónde)

// Públicas: login, recuperación de contraseña y config de la web (las protegidas se validan dentro)
app.use('/api/publico', require('./routes/web/publicoRoutes')); // página web: sin login
app.use('/api/repartidor', require('./routes/web/repartidorRoutes')); // portal del repartidor: su celular y su PIN
app.use('/api', authRoutes);
app.use('/api', configWebRoutes);

app.use('/api/bitacora', requireOpcion('dashboard'), bitacoraRoutes);
app.use('/api/auditoria', requireOpcion('auditoria'), require('./routes/panel/auditoriaRoutes'));
app.use('/api/reportes', requireOpcion('reportes'), require('./routes/panel/reportesRoutes'));
app.use('/api/caja', requireOpcion('caja'), require('./routes/panel/cajaRoutes'));
app.use('/api/reclamaciones', requireOpcion('reclamaciones'), require('./routes/panel/reclamacionesRoutes'));
app.use('/api', require('./routes/panel/sitioRoutes')); // /api/sedes y /api/entrenadoras (permiso por ruta)
// Huella de CLIENTES para asistencia (el login biométrico del staff se eliminó)
const webauthnClientesRoutes = require('./routes/panel/webauthnClientesRoutes');
app.use('/api/webauthn/clientes', webauthnClientesRoutes);
app.use('/api/usuarios', requireOpcion('usuarios'), usuarioRoutes);
app.use('/api/equipos', requireOpcion('configuracion'), require('./routes/panel/equiposRoutes'));
app.use('/api/mi-perfil', require('./routes/panel/miPerfilRoutes')); // cualquier trabajador con sesión
app.use('/api/notificaciones', require('./routes/panel/notificacionesRoutes')); // campana del panel
app.use('/api/personal/asistencias', requireOpcion('usuarios'), require('./routes/panel/asistenciaPersonalRoutes'));
app.use('/api/perfiles', perfilesRoutes);
const consultasRoutes = require('./routes/panel/consultasRoutes');
app.use('/api/consultas', requireOpcion('inscripcion'), consultasRoutes);
app.use('/api/seguridad', require('./routes/panel/seguridadRoutes')); // PIN de anulación del día (solo Administrador)
app.use('/api/clientes', clienteRoutes);
app.use('/api/membresias', requireOpcion('membresias', 'pagos'), membresiasRoutes);
app.use('/api/catalogo', catalogoRoutes);
app.use('/api/inscripcion', requireOpcion('inscripcion'), inscripcionRoutes);
app.use('/api/pagos', requireOpcion('pagos', 'historial_ventas'), pagosRoutes);
app.use('/api/productos', requireOpcion('productos', 'gestion_tienda'), productosRoutes);
app.use('/api/combos', requireOpcion('productos', 'gestion_tienda'), require('./routes/panel/combosRoutes'));
app.use('/api/comunidad', require('./routes/panel/comunidadRoutes')); // cada ruta pide su permiso (comunidad o inscripción)
app.use('/api/ventas', requireOpcion('productos', 'historial_ventas', 'tienda_online'), ventaRoutes);
app.use('/api/rutinas', requireOpcion('rutinas'), rutinasRoutes);
app.use('/api/clases', requireOpcion('clases'), require('./routes/panel/clasesRoutes'));
app.use('/api/delivery', requireOpcion('delivery'), require('./routes/panel/deliveryRoutes'));
app.use('/api/asistencias', asistenciaRoutes);
app.use('/api/dashboard', requireOpcion('dashboard'), dashboardRoutes);
app.use('/api/facial', require('./routes/panel/facialRoutes'));

// ---------- Buscadores (Google): robots.txt y sitemap.xml ----------
// Mientras la web corra en una dirección provisional (la laptop por el túnel), no conviene que Google la indexe:
// cuando cambie, quedarían enlaces rotos en los resultados. Con INDEXAR_WEB=1 en el .env (ya en la dirección
// definitiva, WEB_URL_PUBLICA) se permite y se anuncia el sitemap. El sistema interno nunca se indexa.
const PAGINAS_PUBLICAS = ['index', 'membresias', 'tienda', 'espacios', 'entrenadoras', 'locales', 'repartidores', 'reclamaciones', 'terminos', 'privacidad'];
const basePublica = (req) => (process.env.WEB_URL_PUBLICA || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
const indexarWeb = () => process.env.INDEXAR_WEB === '1';
app.get('/robots.txt', (req, res) => {
  res.type('text/plain').set('Cache-Control', 'public, max-age=3600');
  if (!indexarWeb()) return res.send('# Dirección provisional: no indexar (INDEXAR_WEB=1 en el .env para permitirlo)\nUser-agent: *\nDisallow: /\n');
  res.send(['User-agent: *', 'Allow: /paginaweb/', 'Allow: /img/', 'Disallow: /',
    `Sitemap: ${basePublica(req)}/sitemap.xml`, ''].join('\n'));
});
app.get('/sitemap.xml', (req, res) => {
  const base = basePublica(req);
  const urls = PAGINAS_PUBLICAS.map(p => `  <url><loc>${base}/paginaweb/pages/${p}.html</loc><changefreq>${p === 'tienda' || p === 'membresias' ? 'daily' : 'weekly'}</changefreq><priority>${p === 'index' ? '1.0' : p === 'terminos' || p === 'privacidad' ? '0.3' : '0.7'}</priority></url>`);
  res.type('application/xml').set('Cache-Control', 'public, max-age=3600')
    .send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`);
});

// Debe ir después de todas las rutas
const { api404, manejadorErrores } = require('./utils/errores');
app.use('/api', api404);
// Cualquier otra dirección que no existe: la página 404 de la web (con enlaces para seguir), no el texto de Express.
// Solo para quien pide una página (navegador); un script, una foto o un CSS que falta recibe un 404 simple.
const PAGINA_404 = path.join(__dirname, '../../frontend/web/pages/404.html');
app.use((req, res, next) => {
  if ((req.method !== 'GET' && req.method !== 'HEAD') || !req.accepts('html') || /\.(js|css|png|jpe?g|webp|gif|svg|ico|json|map|woff2?)$/i.test(req.path)) return next();
  res.status(404);
  enviarHtmlWeb(req, res, leerHtml(PAGINA_404));
});
app.use(manejadorErrores);

module.exports = app;

// Un solo punto de arranque (server.js). Ejecutar "node src/app.js" también funciona.
if (require.main === module) {
  require('./server');
}
