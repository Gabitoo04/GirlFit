// Compresión de las respuestas (app.js): Brotli o gzip para texto (HTML, JS, CSS, JSON) y nada para lo que ya
// viene comprimido (fotos). Se pide con http "a mano" porque fetch descomprime solo y no deja ver la cabecera real.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const zlib = require('zlib');
const { iniciar } = require('./helpers/entorno');

let ctx;
before(async () => { ctx = await iniciar(); });
after(() => ctx.cerrar());

// Devuelve { status, codificacion, crudo (bytes recibidos), texto (ya descomprimido) }
function pedir(ruta, acepta) {
  return new Promise((ok, mal) => {
    http.get(ctx.base + ruta, { headers: acepta ? { 'accept-encoding': acepta } : {} }, (res) => {
      const partes = [];
      res.on('data', (p) => partes.push(p));
      res.on('end', () => {
        const crudo = Buffer.concat(partes);
        const c = res.headers['content-encoding'];
        const texto = (c === 'br' ? zlib.brotliDecompressSync(crudo) : c === 'gzip' ? zlib.gunzipSync(crudo) : crudo).toString('utf8');
        ok({ status: res.statusCode, codificacion: c, tipo: res.headers['content-type'] || '', crudo, texto });
      });
    }).on('error', mal);
  });
}

describe('Compresión de las respuestas', () => {
  it('la página web sale con Brotli si el navegador lo acepta, con gzip si no, y sin comprimir si no pide', async () => {
    const br = await pedir('/paginaweb/pages/tienda.html', 'br, gzip');
    assert.equal(br.status, 200);
    assert.equal(br.codificacion, 'br');
    const gz = await pedir('/paginaweb/pages/tienda.html', 'gzip');
    assert.equal(gz.codificacion, 'gzip');
    const nada = await pedir('/paginaweb/pages/tienda.html', null);
    assert.equal(nada.codificacion, undefined);
    const sinNonce = (t) => t.replace(/ nonce="[^"]*"/g, ''); // el nonce de la CSP cambia en cada visita
    assert.equal(sinNonce(br.texto), sinNonce(nada.texto), 'el contenido es el mismo');
    assert.ok(br.crudo.length * 2 < nada.crudo.length, `comprimido ${br.crudo.length} B vs ${nada.crudo.length} B`);
  });

  it('los scripts y las respuestas JSON de la API también', async () => {
    const js = await pedir('/paginaweb/js/compras.js', 'br');
    assert.equal(js.codificacion, 'br');
    const api = await pedir('/api/publico/productos', 'br');
    assert.equal(api.status, 200);
    assert.match(api.tipo, /json/);
    assert.ok(Array.isArray(JSON.parse(api.texto)) || typeof JSON.parse(api.texto) === 'object');
  });

  it('las fotos no se vuelven a comprimir (ya vienen comprimidas)', async () => {
    const r = await pedir('/img/logo.png', 'br, gzip');
    if (r.status === 200) assert.equal(r.codificacion, undefined, r.tipo);
  });
});
