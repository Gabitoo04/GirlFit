// Logo activo: al activar uno de la galería (por ejemplo, el navideño) cambia en el panel, la página web y los
// correos. La web usa una versión recortada (sin bordes vacíos). Usa una carpeta temporal: no toca los logos reales.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const { iniciar } = require('./helpers/entorno');

let ctx, admin;
before(async () => { ctx = await iniciar(); admin = await ctx.cliente().login('admin'); });
after(() => ctx.cerrar());

const medidas = async (respuesta) => { const m = await sharp(Buffer.from(await respuesta.arrayBuffer())).metadata(); return [m.width, m.height]; };

describe('Logo activo en el panel, la web y los correos', () => {
  it('sin activar ninguno, la web y el panel muestran el logo original', async () => {
    const web = await ctx.cliente().crudo('/img/logo-web.png');
    assert.equal(web.status, 200);
    assert.equal(web.headers.get('content-type'), 'image/png');
    assert.equal(web.headers.get('cache-control'), 'no-cache');
    assert.equal((await ctx.cliente().crudo('/img/logo.png')).status, 200);
  });

  it('activar un logo con bordes vacíos: el panel lo usa tal cual y la web recortado', async () => {
    // Logo "navideño" de prueba: 800×800 transparente con el dibujo de 300×120 al centro
    const dibujo = await sharp({ create: { width: 300, height: 120, channels: 4, background: { r: 200, g: 30, b: 40, alpha: 1 } } }).png().toBuffer();
    const png = await sharp({ create: { width: 800, height: 800, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: dibujo, left: 250, top: 340 }]).png().toBuffer();
    const subida = await admin.post('/api/logos/upload', { logo_base64: 'data:image/png;base64,' + png.toString('base64') });
    assert.equal(subida.status, 200, JSON.stringify(subida.datos));
    const email = require('../src/services/emailService');
    const antes = await email.logo();

    const r = await admin.post('/api/logos/set_active', { filename: subida.datos.filename });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.deepEqual(await medidas(await ctx.cliente().crudo('/img/logo.png')), [800, 800], 'el panel usa el logo tal cual');
    assert.deepEqual(await medidas(await ctx.cliente().crudo('/img/logo-web.png')), [300, 120], 'la web lo usa sin bordes');
    const despues = await email.logo();
    assert.ok(despues && !despues.equals(antes), 'los correos usan el logo nuevo');
    assert.ok(require('../src/services/configWebService').leer().logo_version, 'queda la versión del logo');
    // La galería dice cuál está en uso (el panel lo marca "En uso") y la versión para la vista previa
    const g = await admin.get('/api/logos');
    assert.equal(g.status, 200);
    assert.ok(g.datos.logos.includes(subida.datos.filename));
    assert.equal(g.datos.activo, subida.datos.filename);
    assert.ok(g.datos.version > 0);
  });

  it('activar un archivo que no existe o con otra ruta no hace nada', async () => {
    assert.equal((await admin.post('/api/logos/set_active', { filename: 'no-existe.png' })).status, 404);
    assert.equal((await admin.post('/api/logos/set_active', { filename: '../../app.js' })).status, 404);
    assert.equal((await ctx.cliente().post('/api/logos/set_active', { filename: 'x.png' })).status, 401);
  });
});
