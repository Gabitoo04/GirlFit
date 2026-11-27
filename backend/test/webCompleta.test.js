// Web "completa": página 404 propia, robots.txt (no indexar mientras la dirección sea provisional), sitemap.xml y la
// tarjeta para compartir (Open Graph) con la dirección completa de la página y de la imagen.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx;
const pedir = (ruta, cabeceras = {}) => fetch(ctx.base + ruta, { headers: cabeceras, redirect: 'manual' });
before(async () => { ctx = await iniciar(); });
after(() => ctx.cerrar());

describe('Página 404', () => {
  it('una dirección que no existe muestra la 404 de la web (con estado 404), no el texto de Express', async () => {
    for (const ruta of ['/no-existe', '/paginaweb/pages/no-existe.html']) {
      const r = await pedir(ruta, { accept: 'text/html' });
      assert.equal(r.status, 404, ruta);
      const html = await r.text();
      assert.match(html, /No encontramos esta página/, ruta);
      assert.match(html, /href="\/paginaweb\/pages\/index\.html"/, 'enlace absoluto al inicio');
      assert.doesNotMatch(html, /Cannot GET/);
    }
  });

  it('la API, los scripts y las fotos que faltan reciben un 404 simple (no la página)', async () => {
    const api = await pedir('/api/no-existe', { accept: 'text/html' });
    assert.equal(api.status, 404);
    assert.doesNotMatch(await api.text(), /No encontramos esta página/);
    const js = await pedir('/paginaweb/js/no-existe.js', { accept: '*/*' });
    assert.equal(js.status, 404);
    assert.doesNotMatch(await js.text(), /No encontramos esta página/);
  });
});

describe('Buscadores: robots.txt y sitemap.xml', () => {
  it('sin INDEXAR_WEB=1 el robots.txt pide no indexar nada (dirección provisional)', async () => {
    const antes = process.env.INDEXAR_WEB;
    delete process.env.INDEXAR_WEB;
    try {
      const r = await pedir('/robots.txt');
      assert.equal(r.status, 200);
      assert.match(await r.text(), /User-agent: \*\nDisallow: \/\n/);
    } finally { if (antes !== undefined) process.env.INDEXAR_WEB = antes; }
  });

  it('con INDEXAR_WEB=1 deja indexar solo la web y anuncia el sitemap con la dirección pública', async () => {
    const antes = { i: process.env.INDEXAR_WEB, u: process.env.WEB_URL_PUBLICA };
    process.env.INDEXAR_WEB = '1';
    process.env.WEB_URL_PUBLICA = 'https://girlfit.example.pe/';
    try {
      const t = await (await pedir('/robots.txt')).text();
      assert.match(t, /Allow: \/paginaweb\//);
      assert.match(t, /Disallow: \/\n/, 'el sistema interno (login, panel, API) no se indexa');
      assert.match(t, /Sitemap: https:\/\/girlfit\.example\.pe\/sitemap\.xml/);
      const r = await pedir('/sitemap.xml');
      assert.match(r.headers.get('content-type'), /xml/);
      const x = await r.text();
      assert.match(x, /<loc>https:\/\/girlfit\.example\.pe\/paginaweb\/pages\/index\.html<\/loc>/);
      assert.match(x, /tienda\.html/);
      assert.doesNotMatch(x, /mi-cuenta|404/, 'ni la cuenta ni la 404 van al sitemap');
    } finally {
      if (antes.i === undefined) delete process.env.INDEXAR_WEB; else process.env.INDEXAR_WEB = antes.i;
      if (antes.u === undefined) delete process.env.WEB_URL_PUBLICA; else process.env.WEB_URL_PUBLICA = antes.u;
    }
  });
});

describe('Tarjeta para compartir (Open Graph) y descripción', () => {
  it('cada página pública trae descripción y tarjeta con la dirección completa de la página y la imagen', async () => {
    for (const p of ['index', 'membresias', 'tienda', 'espacios', 'entrenadoras', 'locales', 'repartidores', 'reclamaciones', 'terminos', 'privacidad', 'mi-cuenta']) {
      const html = await (await pedir(`/paginaweb/pages/${p}.html`)).text();
      assert.match(html, /<meta name="description" content="[^"]{30,}">/, p);
      assert.match(html, new RegExp(`<meta property="og:url" content="${ctx.base}/paginaweb/pages/${p}\\.html">`), p);
      assert.match(html, new RegExp(`<meta property="og:image" content="${ctx.base}/img/og-girlfit\\.jpg">`), p);
      assert.doesNotMatch(html, /__URL_PUBLICA__/, `${p}: no queda la marca sin completar`);
    }
    const img = await pedir('/img/og-girlfit.jpg');
    assert.equal(img.status, 200);
    assert.match(img.headers.get('content-type'), /jpeg/);
  });

  it('con WEB_URL_PUBLICA la tarjeta usa esa dirección; Mi cuenta en /app también queda completa', async () => {
    const antes = process.env.WEB_URL_PUBLICA;
    process.env.WEB_URL_PUBLICA = 'https://girlfit.example.pe';
    try {
      const html = await (await pedir('/paginaweb/pages/tienda.html')).text();
      assert.match(html, /content="https:\/\/girlfit\.example\.pe\/img\/og-girlfit\.jpg"/);
      const app = await (await pedir('/app/')).text();
      assert.doesNotMatch(app, /__URL_PUBLICA__/);
      assert.match(app, /<meta name="robots" content="noindex">/, 'Mi cuenta no se indexa');
    } finally { if (antes === undefined) delete process.env.WEB_URL_PUBLICA; else process.env.WEB_URL_PUBLICA = antes; }
  });
});

describe('Ícono de la pestaña (favicon)', () => {
  it('las páginas usan el ícono liviano: el logo activo achicado a 64 px, de unos pocos KB', async () => {
    const html = await (await pedir('/paginaweb/pages/index.html')).text();
    assert.match(html, /<link rel="icon" type="image\/png" href="\/img\/logo-icono\.png">/);
    const r = await pedir('/img/logo-icono.png');
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /png/);
    const png = Buffer.from(await r.arrayBuffer());
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [64, 64]);
    assert.ok(png.length < 30 * 1024, `pesa ${png.length} bytes`);
  });
});

describe('Librerías servidas por el propio servidor (sin CDN externos)', () => {
  it('ninguna página de la web ni del panel carga Bootstrap, íconos, SweetAlert o Leaflet desde un CDN', async () => {
    const paginas = ['index', 'membresias', 'tienda', 'espacios', 'entrenadoras', 'locales', 'repartidores', 'reclamaciones', 'terminos', 'privacidad', 'mi-cuenta'].map(p => `/paginaweb/pages/${p}.html`);
    for (const ruta of [...paginas, '/login']) {
      const html = await (await pedir(ruta)).text();
      assert.doesNotMatch(html, /https:\/\/(cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com)/, ruta);
    }
  });

  it('los archivos locales responden con su tipo (y las fuentes de íconos también)', async () => {
    const casos = [
      ['/vendor/bootstrap/css/bootstrap.min.css', /css/], ['/vendor/bootstrap/js/bootstrap.bundle.min.js', /javascript/],
      ['/vendor/bootstrap-icons/bootstrap-icons.min.css', /css/], ['/vendor/bootstrap-icons/fonts/bootstrap-icons.woff2', /font|octet/],
      ['/vendor/fontawesome/css/all.min.css', /css/], ['/vendor/fontawesome/webfonts/fa-solid-900.woff2', /font|octet/],
      ['/vendor/sweetalert2/sweetalert2.all.min.js', /javascript/], ['/vendor/leaflet/leaflet.js', /javascript/], ['/vendor/leaflet/leaflet.css', /css/]
    ];
    for (const [ruta, tipo] of casos) {
      const r = await pedir(ruta);
      assert.equal(r.status, 200, ruta);
      assert.match(r.headers.get('content-type') || '', tipo, ruta);
    }
    assert.equal((await pedir('/vendor/bootstrap/../package.json')).status, 404, 'solo la carpeta de distribución');
    // Un archivo inventado (como los que pide un escáner) es 404, no un error del servidor
    for (const ruta of ['/vendor/bootstrap/3432860840133922517', '/vendor/leaflet/x/y.js', '/img/no-existe.png']) {
      assert.equal((await pedir(ruta)).status, 404, ruta);
    }
    assert.equal((await pedir('/vendor/fontawesome/package.json')).status, 404, 'de Font Awesome solo sus estilos y fuentes');
  });
});
