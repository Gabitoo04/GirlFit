// Nombre del gimnasio y ciudad configurables (Configuración → Datos del gimnasio): para instalar el sistema en otro
// gimnasio sin tocar el código. La web, el panel, los correos, los PDF y los textos legales usan lo guardado.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');
const { marca, ciudad, marcaArchivo, marcaTarjeta } = require('../src/utils/marca');

let ctx, admin, web;
const DATOS = { razon_social: 'Inversiones Fuerza Norte S.A.C.', ruc: '20512345678', direccion: 'Av. Grau 321, Piura', telefono: '+51 987 654 321', correo: 'hola@fuerzanorte.pe' };
before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  web = ctx.cliente();
});
after(async () => {
  await admin.put('/api/empresa', { ...DATOS, nombre_comercial: 'GIRL FIT', ciudad: 'Chiclayo' });
  return ctx.cerrar();
});

describe('Nombre del gimnasio configurable', () => {
  it('por defecto es GIRL FIT en Chiclayo', () => {
    assert.equal(marca(), 'GIRL FIT');
    assert.equal(ciudad(), 'Chiclayo');
    assert.equal(marcaArchivo(), 'GIRLFIT');
  });

  it('valida el nombre y la ciudad; si no llegan, se conservan', async () => {
    assert.equal((await admin.put('/api/empresa', { ...DATOS, nombre_comercial: 'x' })).status, 400);
    assert.equal((await admin.put('/api/empresa', { ...DATOS, ciudad: '' })).status, 400);
    assert.equal((await admin.put('/api/empresa', DATOS)).status, 200, 'sin los campos nuevos (pantallas antiguas)');
    assert.equal(marca(), 'GIRL FIT');
  });

  it('al cambiarlo, la web, el panel, los textos legales, los correos y los PDF usan el nuevo', async () => {
    const r = await admin.put('/api/empresa', { ...DATOS, nombre_comercial: 'Fuerza Ñandú', ciudad: 'Piura' });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.deepEqual([marca(), ciudad(), marcaArchivo(), marcaTarjeta()], ['Fuerza Ñandú', 'Piura', 'FuerzaNandu', 'FUERZANANDU']);

    const sinComentarios = (h) => h.replace(/<!--[\s\S]*?-->/g, '');
    const inicio = sinComentarios(await fetch(`${ctx.base}/paginaweb/pages/index.html`).then(x => x.text()));
    assert.match(inicio, /<title>Fuerza Ñandú \|/);
    assert.match(inicio, /<meta name="gf-marca" content="Fuerza Ñandú" data-publico="mujeres">/);
    assert.match(inicio, /en Piura/);
    assert.match(inicio, new RegExp(`© ${new Date().getFullYear()} Fuerza Ñandú`));
    assert.doesNotMatch(inicio, /__MARCA__|__CIUDAD__|__ANIO__|__CORREO__|GIRL FIT|Girl Fit|Chiclayo|hola@girlfit/);
    assert.match(inicio, /mailto:hola@fuerzanorte\.pe/, 'el correo del pie es el de Datos del gimnasio');

    const login = await fetch(`${ctx.base}/login`).then(x => x.text());
    assert.match(login, /<title>Fuerza Ñandú/);
    assert.doesNotMatch(login, /__MARCA__/);

    const legal = (await web.get('/api/publico/legal')).datos;
    assert.match(JSON.stringify(legal.terminos), /\(en adelante, \\"Fuerza Ñandú\\"\)/);
    assert.doesNotMatch(JSON.stringify(legal), /GIRL FIT/);
    assert.match(require('../src/services/consentimientoService').TEXTO[0], /^Autorizo a Fuerza Ñandú/);

    assert.match(require('../src/services/legalService').RESPONSABILIDAD.join(' '), /informado a Fuerza Ñandú/);
  });

  it('gimnasio mixto: la web, los términos y el PDF ya no dicen que es solo para mujeres', async () => {
    const r = await admin.put('/api/empresa', { ...DATOS, nombre_comercial: 'Fuerza Ñandú', ciudad: 'Piura', publico: 'mixto' });
    assert.equal(r.status, 200);
    assert.equal(r.datos.publico, 'mixto');
    const quitar = (h) => h.replace(/<!--[\s\S]*?-->/g, '');
    const inicio = await fetch(`${ctx.base}/paginaweb/pages/index.html`).then(x => x.text());
    assert.doesNotMatch(inicio, /solo-mujeres|<!--mixto-->/, 'los bloques se resuelven en el servidor');
    assert.doesNotMatch(quitar(inicio), /mujeres/i);
    assert.match(inicio, /<title>Fuerza Ñandú \| Gimnasio<\/title>/);
    assert.match(inicio, /Un espacio para todos/);
    assert.match(inicio, /data-publico="mixto"/);
    for (const p of ['tienda', 'espacios', 'membresias', 'terminos']) {
      assert.doesNotMatch(quitar(await fetch(`${ctx.base}/paginaweb/pages/${p}.html`).then(x => x.text())), /para mujeres/i, p);
    }
    const legal = (await web.get('/api/publico/legal')).datos;
    assert.equal(legal.terminos[1].titulo, '2. Acceso a la zona de entrenamiento');
    assert.doesNotMatch(JSON.stringify(legal.terminos), /exclusivo para mujeres/);

    // Trato: términos, consentimiento, correos, notificaciones de la app y mensajes de error sin femenino
    const todo = JSON.stringify(legal);
    assert.doesNotMatch(todo, /\b(clienta|clientas|socia|socias)\b/i, 'términos y privacidad');
    assert.match(todo, /el cliente decide si renueva/);
    assert.doesNotMatch(require('../src/services/legalService').RESPONSABILIDAD.join(' '), /\bapta\b|entrenadoras/);
    const emailService = require('../src/services/emailService');
    await emailService.enviar({ to: 'mixto@correo.pe', subject: '¡Bienvenida a Fuerza Ñandú!', html: '<p>Precio de socia para nuestras clientas</p>' });
    const correo = emailService.enviados[emailService.enviados.length - 1];
    assert.equal(correo.subject, '¡Te damos la bienvenida a Fuerza Ñandú!');
    assert.equal(correo.html, '<p>Precio de socio para nuestros clientes</p>');
    const push = require('../src/services/pushService');
    assert.equal(require('../src/utils/marca').adaptar('Hola, socia: tu clase es hoy'), 'Hola, socio: tu clase es hoy');
    const err = await admin.get('/api/clientes/99999999');
    if (err.status === 404) assert.doesNotMatch(err.datos.error || '', /\bclienta\b/i, 'mensajes de error');
    void push;

    await admin.put('/api/empresa', { ...DATOS, nombre_comercial: 'Fuerza Ñandú', ciudad: 'Piura', publico: 'mujeres' });
    const otra = await fetch(`${ctx.base}/paginaweb/pages/index.html`).then(x => x.text());
    assert.match(otra, /Un espacio solo para mujeres/);
    assert.equal((await web.get('/api/publico/legal')).datos.terminos[1].titulo, '2. Espacio exclusivo para mujeres');
  });

  it('los marcadores no quedan sin completar en ninguna página de la web', async () => {
    for (const p of ['tienda', 'membresias', 'entrenadoras', 'espacios', 'locales', 'terminos', 'privacidad', 'reclamaciones', 'repartidores', 'mi-cuenta']) {
      const html = await fetch(`${ctx.base}/paginaweb/pages/${p}.html`).then(x => x.text());
      assert.doesNotMatch(html, /__MARCA__|__CIUDAD__|__ANIO__|__CORREO__/, p);
      assert.match(html, /Fuerza Ñandú/, p);
    }
  });
});
