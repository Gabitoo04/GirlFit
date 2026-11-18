// Fotos de la tienda: el JSON de la web lleva direcciones (no base64) y cada foto se sirve aparte con caché larga
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]), Buffer.from('producto-1')]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]), Buffer.from('producto-2')]);
const dataUrl = (tipo, b) => `data:${tipo};base64,` + b.toString('base64');

let ctx, admin, web;
const creados = [];
before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  web = ctx.cliente();
});
after(async () => {
  try { if (creados.length) await ctx.pool.query("UPDATE productos SET estado = 'Eliminado' WHERE id IN (?)", [creados]); }
  finally { await ctx.cerrar(); }
});

async function crear(extra) {
  const r = await admin.post('/api/productos', { nombre: `Foto prueba ${Date.now()} ${Math.random()}`, categoria: 'Suplementos', precio: 50, stock: 10, ...extra });
  if (r.status === 201) creados.push(r.datos.id);
  return r;
}

describe('Fotos de la tienda', () => {
  it('el JSON lleva direcciones y cada foto se descarga aparte, con caché de un año', async () => {
    const fotos = [dataUrl('image/png', PNG), dataUrl('image/jpeg', JPG)];
    const p = await crear({ imagen: fotos[0], imagenes: fotos });
    assert.equal(p.status, 201, JSON.stringify(p.datos));
    const pub = (await web.get('/api/publico/productos')).datos.find(x => x.id === p.datos.id);
    assert.equal(pub.imagenes.length, 2);
    assert.ok(!JSON.stringify(pub).includes('base64'), 'sin fotos en base64');
    assert.match(pub.imagen, new RegExp(`^http://[^/]+/api/publico/productos/${p.datos.id}/foto/0[?]v=[0-9a-f]{12}$`), 'dirección completa (la app la necesita)');
    for (const [i, esperado, tipo] of [[0, PNG, 'image/png'], [1, JPG, 'image/jpeg']]) {
      const r = await fetch(pub.imagenes[i]);
      assert.equal(r.status, 200);
      assert.equal(r.headers.get('content-type'), tipo);
      assert.match(r.headers.get('cache-control'), /max-age=31536000/);
      assert.deepEqual(Buffer.from(await r.arrayBuffer()), esperado);
    }
    // Al cambiar las fotos cambia la versión: el navegador baja la nueva
    assert.equal((await admin.put(`/api/productos/${p.datos.id}`, { imagen: fotos[1], imagenes: [fotos[1]] })).status, 200);
    const nuevo = (await web.get('/api/publico/productos')).datos.find(x => x.id === p.datos.id);
    assert.equal(nuevo.imagenes.length, 1);
    assert.notEqual(nuevo.imagen, pub.imagen);
    // Una foto que no existe, o de un producto inactivo, no se sirve
    assert.equal((await fetch(ctx.base + `/api/publico/productos/${p.datos.id}/foto/5`)).status, 404);
    assert.equal((await admin.put(`/api/productos/${p.datos.id}`, { estado: 'Inactivo' })).status, 200);
    assert.equal((await fetch(ctx.base + `/api/publico/productos/${p.datos.id}/foto/0`)).status, 404);
  });

  it('sin foto llega null; solo se guardan imágenes de verdad', async () => {
    const sin = await crear({});
    assert.equal((await web.get('/api/publico/productos')).datos.find(x => x.id === sin.datos.id).imagen, null);
    const html = dataUrl('text/html', Buffer.from('<script>alert(1)</script>'));
    const disfrazada = dataUrl('image/png', Buffer.from('esto es texto, no una imagen'));
    for (const malo of [{ imagen: html }, { imagenes: [disfrazada] }, { imagen: 'javascript:alert(1)' }, { imagenes: Array(9).fill(dataUrl('image/png', PNG)) }]) {
      const r = await crear(malo);
      assert.equal(r.status, 400, JSON.stringify(malo).slice(0, 60));
    }
  });
});
