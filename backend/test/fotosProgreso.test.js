// Fotos de progreso: la socia las sube desde la app y SOLO ella las ve (ni otra socia, ni el panel, ni sin sesión).
// Se guardan sin los datos ocultos de la foto (EXIF/GPS), achicadas, y al eliminarlas se borra el archivo.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { iniciar } = require('./helpers/entorno');

let ctx, foto, grande;
const URL = '/api/publico/mi-cuenta/fotos-progreso';

function app(token) {
  const pedir = async (metodo, url, cuerpo, tipo = 'application/json') => {
    const r = await fetch(ctx.base + url, {
      method: metodo,
      headers: { 'content-type': tipo, ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: cuerpo === undefined ? undefined : (Buffer.isBuffer(cuerpo) ? cuerpo : JSON.stringify(cuerpo))
    });
    const esJson = (r.headers.get('content-type') || '').includes('json');
    return { status: r.status, tipo: r.headers.get('content-type'), datos: esJson ? await r.json() : Buffer.from(await r.arrayBuffer()) };
  };
  return {
    get: (u) => pedir('GET', u),
    post: (u, c) => pedir('POST', u, c ?? {}),
    subir: (u, buf, tipo = 'image/jpeg') => pedir('POST', u, buf, tipo)
  };
}

async function socia() {
  const c = await ctx.crearClienta({ conMembresia: true });
  const r = await ctx.entrarMiCuenta(ctx.cliente(), c.dni, { app: true });
  assert.equal(r.status, 200, JSON.stringify(r.datos));
  return { ...c, celu: app(r.datos.token) };
}

before(async () => {
  ctx = await iniciar();
  // Foto con datos ocultos: el EXIF lleva el modelo del celular (como haría uno real con el GPS)
  foto = await sharp({ create: { width: 400, height: 300, channels: 3, background: { r: 255, g: 158, b: 196 } } })
    .jpeg().withExif({ IFD0: { Make: 'CelularSecreto', Model: 'Modelo 123' } }).toBuffer();
  grande = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: { r: 10, g: 20, b: 30 } } }).png().toBuffer();
});
after(() => ctx.cerrar());

describe('Fotos de progreso', () => {
  it('sube, lista y ve su foto: sin los datos ocultos y achicada a 1600 px', async () => {
    assert.match(foto.toString('latin1'), /CelularSecreto/, 'la foto de prueba sí trae EXIF');
    const s = await socia();
    const r = await s.celu.subir(`${URL}?cliente=${s.id}`, foto);
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const g = await s.celu.subir(`${URL}?cliente=${s.id}`, grande, 'image/png');
    assert.equal(g.status, 200, JSON.stringify(g.datos));
    assert.deepEqual([g.datos.ancho, g.datos.alto], [1600, 1200]);

    const lista = (await s.celu.get(`${URL}?cliente=${s.id}`)).datos;
    assert.equal(lista.length, 2);
    const ver = await s.celu.get(`${URL}/${r.datos.id}/archivo?cliente=${s.id}`);
    assert.equal(ver.status, 200);
    assert.match(ver.tipo, /image\/jpeg/);
    assert.doesNotMatch(ver.datos.toString('latin1'), /CelularSecreto/, 'el archivo guardado no tiene EXIF');
    const meta = await sharp(ver.datos).metadata();
    assert.equal(meta.exif, undefined);
  });

  it('nadie más la ve: ni otra socia, ni sin sesión, ni el panel del gimnasio', async () => {
    const duena = await socia();
    const otra = await socia();
    const r = await duena.celu.subir(`${URL}?cliente=${duena.id}`, foto);
    assert.equal(r.status, 200);
    assert.equal((await otra.celu.get(`${URL}?cliente=${duena.id}`)).status, 401, 'no puede pedir la lista de otra');
    assert.equal((await otra.celu.get(`${URL}/${r.datos.id}/archivo?cliente=${otra.id}`)).status, 404, 'ni su archivo con su propia cuenta');
    assert.equal((await otra.celu.post(`${URL}/${r.datos.id}/eliminar`, { cliente_id: otra.id })).status, 404, 'ni eliminarla');
    assert.equal((await app().get(`${URL}/${r.datos.id}/archivo`)).status, 401, 'sin sesión no responde');
    const admin = await ctx.cliente().login('admin');
    assert.equal((await admin.get(`${URL}/${r.datos.id}/archivo`)).status, 401, 'el personal no tiene acceso');
    assert.equal((await duena.celu.get(`${URL}/${r.datos.id}/archivo?cliente=${duena.id}`)).status, 200);
  });

  it('eliminar borra el archivo y la quita de su lista', async () => {
    const s = await socia();
    const r = await s.celu.subir(`${URL}?cliente=${s.id}`, foto);
    const [[f]] = await ctx.pool.query('SELECT archivo FROM fotos_progreso WHERE id = ?', [r.datos.id]);
    const ruta = path.join(process.env.FOTOS_PROGRESO_DIR, f.archivo);
    assert.ok(fs.existsSync(ruta));
    assert.equal((await s.celu.post(`${URL}/${r.datos.id}/eliminar`, { cliente_id: s.id })).status, 200);
    assert.ok(!fs.existsSync(ruta), 'el archivo ya no existe');
    assert.equal((await s.celu.get(`${URL}?cliente=${s.id}`)).datos.length, 0);
    assert.equal((await s.celu.get(`${URL}/${r.datos.id}/archivo?cliente=${s.id}`)).status, 404);
  });

  it('rechaza lo que no es una imagen', async () => {
    const s = await socia();
    const r = await s.celu.subir(`${URL}?cliente=${s.id}`, Buffer.from('esto no es una foto'.repeat(20)));
    assert.equal(r.status, 400);
    assert.equal((await s.celu.subir(`${URL}?cliente=${s.id}`, Buffer.alloc(0))).status, 400);
  });
});
