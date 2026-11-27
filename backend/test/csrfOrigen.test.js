// Defensa extra contra CSRF (hallazgo del escaneo ZAP del 26/11): un cambio en la API que llega con el Origin de otro
// sitio web se rechaza aunque traiga la cookie de sesión; desde el propio dominio o sin Origin (app, servidores) pasa.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx, admin;
before(async () => { ctx = await iniciar(); admin = await ctx.cliente().login('admin'); });
after(() => ctx.cerrar());

const pedir = (url, origen) => fetch(ctx.base + url, {
  method: 'POST',
  headers: { 'content-type': 'application/json', cookie: admin.cookie(), ...(origen ? { origin: origen } : {}) },
  body: JSON.stringify({})
});

describe('Origen de los cambios en la API', () => {
  it('desde otro sitio web: 403, aunque tenga la sesión del personal', async () => {
    for (const origen of ['https://sitio-malo.example', 'null', 'no es una url']) {
      const r = await pedir('/api/notificaciones/leidas', origen);
      assert.equal(r.status, 403, origen);
      assert.match((await r.json()).error, /Origen no permitido/);
    }
  });

  it('desde el mismo dominio o sin Origin: pasa', async () => {
    const host = new URL(ctx.base).host;
    assert.equal((await pedir('/api/notificaciones/leidas', `http://${host}`)).status, 200);
    assert.equal((await pedir('/api/notificaciones/leidas')).status, 200, 'la app del celular y los avisos de Mercado Pago no mandan Origin');
  });

  it('las lecturas (GET) no se tocan', async () => {
    const r = await fetch(ctx.base + '/api/publico/planes', { headers: { origin: 'https://sitio-malo.example' } });
    assert.equal(r.status, 200);
  });
});
