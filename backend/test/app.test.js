// App instalable (PWA): el servidor entrega el manifest y el service worker, sin necesidad de sesión.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx, web;
before(async () => { ctx = await iniciar(); web = ctx.cliente(); });
after(() => ctx.cerrar());

describe('App instalable', () => {
  it('manifest con nombre, íconos y modo ventana', async () => {
    const r = await web.crudo('/manifest.webmanifest');
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /manifest\+json/);
    const m = await r.json();
    assert.equal(m.short_name, 'GIRL FIT');
    assert.equal(m.display, 'standalone');
    assert.equal(m.start_url, '/login');
    for (const i of m.icons) assert.equal((await web.crudo(i.src)).status, 200, i.src);
  });

  it('service worker en la raíz, sin caché y con aviso si el servidor está apagado', async () => {
    const r = await web.crudo('/sw.js');
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /javascript/);
    assert.match(r.headers.get('cache-control'), /no-cache/);
    const codigo = await r.text();
    assert.match(codigo, /navigationPreload/, 'usa la precarga (la URL fija necesita las cabeceras originales)');
    assert.match(codigo, /No hay conexión con GIRL FIT/, 'el personal ve que el sistema no responde');
    assert.match(codigo, /Volvemos en un momento/, 'los clientes de la web ven un aviso sin nada técnico');
  });
});
