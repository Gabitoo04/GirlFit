// Logo activo: al activar uno de la galería (por ejemplo, el navideño) cambia en el panel, la página web y los
// correos. La web usa una versión recortada (sin bordes vacíos) y las dos son livianas. Usa una carpeta temporal: no toca los logos reales.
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

  it('activar un logo con bordes vacíos: el panel lo usa achicado y la web recortado', async () => {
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
    assert.deepEqual(await medidas(await ctx.cliente().crudo('/img/logo.png')), [512, 512], 'el panel lo usa achicado a 512 px');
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

  it('un logo activo pesado de antes se aliviana solo y sigue marcado En uso', async () => {
    const cfg = require('../src/services/configWebService');
    const fs = require('fs'), path = require('path');
    // Logo de 700 px con ruido (pesa más de 150 KB), copiado tal cual como hacía la versión anterior
    const crudo = require('crypto').randomBytes(700 * 700 * 3);
    const pesado = await sharp(crudo, { raw: { width: 700, height: 700, channels: 3 } }).png().toBuffer();
    const subida = await admin.post('/api/logos/upload', { logo_base64: 'data:image/png;base64,' + pesado.toString('base64') });
    assert.equal(subida.status, 200, JSON.stringify(subida.datos));
    const dir = process.env.LOGOS_IMG_DIR;
    fs.writeFileSync(path.join(dir, 'logo.png'), pesado);
    const { logo_activo, ...resto } = cfg.leer(); // sin logo_activo: como un logo puesto antes
    fs.writeFileSync(process.env.CONFIG_WEB_FILE, JSON.stringify(resto));
    await cfg.alivianarLogoActivo();
    assert.ok(fs.statSync(path.join(dir, 'logo.png')).size < pesado.length / 2, 'el panel queda liviano');
    assert.deepEqual(await medidas(await ctx.cliente().crudo('/img/logo.png')), [512, 512]);
    assert.equal((await admin.get('/api/logos')).datos.activo, subida.datos.filename, 'sigue marcado En uso');
  });

  it('activar un archivo que no existe o con otra ruta no hace nada', async () => {
    assert.equal((await admin.post('/api/logos/set_active', { filename: 'no-existe.png' })).status, 404);
    assert.equal((await admin.post('/api/logos/set_active', { filename: '../../app.js' })).status, 404);
    assert.equal((await ctx.cliente().post('/api/logos/set_active', { filename: 'x.png' })).status, 401);
  });
});
