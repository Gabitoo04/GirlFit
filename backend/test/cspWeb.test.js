// CSP de la página web pública y de la app de las clientas: sin 'unsafe-inline' en los scripts. Cada página lleva un
// nonce distinto en cada visita en todos sus <script>, y 'strict-dynamic' deja correr lo que esos scripts cargan
// (el SDK de Mercado Pago). Un <script> inyectado por un atacante no conoce el nonce y el navegador no lo ejecuta.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx;
const scriptSrc = (csp) => (/(?:^|;)\s*script-src ([^;]*)/.exec(csp) || [])[1] || '';

async function pagina(ruta, cabeceras = {}) {
  const r = await fetch(ctx.base + ruta, { headers: { accept: 'text/html', ...cabeceras }, redirect: 'manual' });
  const csp = r.headers.get('content-security-policy') || '';
  return { status: r.status, csp, src: scriptSrc(csp), html: await r.text() };
}

describe('CSP de la web sin código en línea', () => {
  before(async () => { ctx = await iniciar(); });
  after(async () => { await ctx.cerrar(); });

  for (const ruta of ['/paginaweb/pages/index.html', '/paginaweb/pages/tienda.html', '/paginaweb/pages/membresias.html',
    '/paginaweb/pages/mi-cuenta.html', '/app/', '/app/pago', '/paginaweb/pages/no-existe.html']) {
    it(`${ruta}: nonce en cada <script> y sin 'unsafe-inline'`, async () => {
      const p = await pagina(ruta);
      assert.ok(p.status === 200 || p.status === 404, `estado ${p.status}`);
      assert.doesNotMatch(p.src, /unsafe-inline/);
      assert.match(p.src, /'strict-dynamic'/);
      const nonce = (/'nonce-([A-Za-z0-9+/=]+)'/.exec(p.src) || [])[1];
      assert.ok(nonce, 'la CSP trae un nonce');
      const scripts = p.html.match(/<script\b[^>]*>/gi) || [];
      if (p.status === 200) assert.ok(scripts.length > 0, 'la página tiene scripts'); // la 404 no tiene
      for (const s of scripts) assert.ok(s.includes(`nonce="${nonce}"`), `sin el nonce de esta respuesta: ${s}`);
      assert.doesNotMatch(p.html, /<script\b[^>]*>[^<\s]/i, 'ningún <script> con código en línea');
    });
  }

  it('el nonce cambia en cada visita', async () => {
    const a = await pagina('/paginaweb/pages/index.html'), b = await pagina('/paginaweb/pages/index.html');
    assert.notEqual(/'nonce-([^']+)'/.exec(a.src)[1], /'nonce-([^']+)'/.exec(b.src)[1]);
  });

  it('estilos y código de la web con la versión de su archivo: el navegador los guarda un año', async () => {
    const p = await pagina('/paginaweb/pages/tienda.html');
    const propios = [...p.html.matchAll(/(?:src|href)="((?:\.\.\/(?:js|style)|\/js)\/[^"]+)"/g)].map(m => m[1]);
    assert.ok(propios.length >= 3, 'la tienda tiene sus estilos y scripts propios');
    for (const url of propios) {
      assert.match(url, /\?v=[0-9a-z]+$/, `con versión: ${url}`);
      const r = await fetch(new URL(url, ctx.base + '/paginaweb/pages/tienda.html'));
      assert.equal(r.status, 200, url);
      assert.match(r.headers.get('cache-control') || '', /max-age=31536000, immutable/, `guardado un año: ${url}`);
    }
    // Un ?v= que no es el del archivo actual (escrito a mano, viejo) se sigue revisando en cada visita
    const viejo = await fetch(ctx.base + '/paginaweb/js/compras.js?v=20200101');
    assert.equal(viejo.status, 200);
    assert.doesNotMatch(viejo.headers.get('cache-control') || '', /immutable/);
  });

  it('la tarjeta para compartir sigue con la dirección completa', async () => {
    const p = await pagina('/paginaweb/pages/index.html');
    assert.doesNotMatch(p.html, /__URL_PUBLICA__/);
  });
});
