// Tamaño máximo de los datos (middlewares/limiteDatos.js): la web y la app aceptan 100 KB; el personal con sesión,
// 10 MB (fotos dentro del JSON); la postulación de repartidor, su foto (9 MB).
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx;
before(async () => { ctx = await iniciar(); });
after(() => ctx.cerrar());

const relleno = (kb) => 'x'.repeat(kb * 1024);

async function enviarFormulario(url, kb) {
  const r = await fetch(ctx.base + url, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ codigo: 'ABCD-EFGH', relleno: relleno(kb) })
  });
  return r.status;
}

describe('Tamaño de los datos que llegan', () => {
  it('web sin sesión: un JSON de 200 KB se rechaza con 413 y el mensaje claro', async () => {
    const r = await ctx.cliente().post('/api/publico/mi-cuenta/ingresar', { usuario: '12345678', password: 'x', relleno: relleno(200) });
    assert.equal(r.status, 413);
    assert.match(r.datos.error, /demasiado grandes/);
  });

  it('web sin sesión: un JSON normal (pocos KB) sí se atiende', async () => {
    const r = await ctx.cliente().post('/api/publico/mi-cuenta/ingresar', { usuario: '12345678', password: 'x', relleno: relleno(50) });
    assert.notEqual(r.status, 413);
  });

  it('portal del repartidor y formularios sin sesión también tienen el límite', async () => {
    const r = await ctx.cliente().post('/api/repartidor/ingresar', { celular: '912345678', pin: '0000', relleno: relleno(200) });
    assert.equal(r.status, 413);
    assert.equal(await enviarFormulario('/equipo', 200), 413);
    assert.notEqual(await enviarFormulario('/equipo', 10), 413);
  });

  it('personal con sesión: un JSON de 3 MB (una foto) se atiende', async () => {
    const panel = ctx.cliente();
    await panel.login('admin');
    const r = await panel.post('/api/productos', { relleno: relleno(3 * 1024) }); // sin nombre: lo rechaza la validación, no el tamaño
    assert.notEqual(r.status, 413);
    assert.equal(r.status, 400);
  });

  it('postular como repartidor: la foto (2 MB en el JSON) llega a la validación', async () => {
    const r = await ctx.cliente().post('/api/publico/repartidores/postular', { foto: 'data:image/jpeg;base64,' + 'A'.repeat(2 * 1024 * 1024) });
    assert.notEqual(r.status, 413);
  });
});
