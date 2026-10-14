// Aceptación de los términos en recepción: la clienta (o su apoderado) los lee ANTES de aceptarlos.
// Código al correo junto con los términos (recomendado) u hoja impresa firmada; queda registrado cuál se usó.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx, admin, plan, email;
const dni = () => String(77000000 + Math.floor(Math.random() * 999999));
const nacimiento = (anios) => {
  const d = new Date(); d.setFullYear(d.getFullYear() - anios); d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  [[plan]] = await ctx.pool.query("SELECT nombre FROM membresias WHERE estado = 'Activo' LIMIT 1");
  email = require('../src/services/emailService');
});
after(() => ctx.cerrar());

const base = (doc, extra = {}) => ({
  documento: doc, nombre: 'Clienta Terminos Prueba', telefono: '987654321', correo: `terminos.${doc}@prueba.com`,
  fecha_nacimiento: nacimiento(25), membresia_tipo: plan.nombre, metodo_pago: 'Efectivo', ...extra
});
const ficha = async (doc) => (await ctx.pool.query('SELECT id, terminos_medio, terminos_version, correo_verificado FROM clientes WHERE documento = ?', [doc]))[0][0];

describe('Términos: código al correo', () => {
  it('envía los términos en PDF con el código de aceptación', async () => {
    const correo = `lee.${dni()}@prueba.com`;
    const r = await admin.post('/api/inscripcion/terminos/codigo', { correo, nombre: 'Ana Lectora' });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal(r.datos.correo, correo);
    const c = email.enviados.filter(x => x.to === correo).pop();
    assert.match(c.subject, /Términos y condiciones de GIRL FIT: tu código \d{6}/);
    assert.match(c.html, /dicta este código en recepción/);
    const [pdf] = c.attachments;
    assert.equal(pdf.contentType, 'application/pdf');
    assert.equal(pdf.content.subarray(0, 4).toString(), '%PDF');
  });

  it('con el código correcto se inscribe, queda "Código al correo" y su correo verificado', async () => {
    const d = dni();
    const datos = base(d);
    await admin.post('/api/inscripcion/terminos/codigo', { correo: datos.correo });
    const r = await admin.post('/api/inscripcion', { ...datos, codigo_terminos: '123456', correo_terminos: datos.correo });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const c = await ficha(d);
    assert.equal(c.terminos_medio, `Código al correo (${datos.correo})`);
    assert.ok(c.terminos_version);
    assert.equal(c.correo_verificado, 1);
  });

  it('con un código incorrecto no se inscribe', async () => {
    const d = dni();
    const datos = base(d);
    await admin.post('/api/inscripcion/terminos/codigo', { correo: datos.correo });
    const r = await admin.post('/api/inscripcion', { ...datos, codigo_terminos: '000000', correo_terminos: datos.correo });
    assert.equal(r.status, 400);
    assert.match(r.datos.error, /Código incorrecto/);
    assert.equal(await ficha(d), undefined, 'no se creó la clienta');
  });

  it('el código debe ser del correo de la clienta o de su apoderado', async () => {
    const d = dni();
    const otro = `otra.persona.${d}@prueba.com`;
    await admin.post('/api/inscripcion/terminos/codigo', { correo: otro });
    const r = await admin.post('/api/inscripcion', { ...base(d), codigo_terminos: '123456', correo_terminos: otro });
    assert.equal(r.status, 400);
    assert.match(r.datos.error, /correo de la clienta o al de su apoderado/);
  });

  it('menor sin correo: el código lo recibe y dicta su apoderado', async () => {
    const d = dni();
    const apoderado = `apoderado.${d}@prueba.com`;
    await admin.post('/api/inscripcion/terminos/codigo', { correo: apoderado, nombre: 'Rosa Madre Prueba' });
    const r = await admin.post('/api/inscripcion', {
      ...base(d, { telefono: '', correo: '', fecha_nacimiento: nacimiento(9) }),
      apoderado_nombre: 'Rosa Madre Prueba', apoderado_documento: '41234500', apoderado_parentesco: 'Madre', apoderado_correo: apoderado, apoderado_telefono: '912000111',
      codigo_terminos: '123456', correo_terminos: apoderado
    });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal((await ficha(d)).terminos_medio, `Código al correo (${apoderado})`);
  });
});

describe('Términos: hoja impresa', () => {
  it('quien no tiene correo acepta firmando la hoja y queda registrado', async () => {
    const d = dni();
    const r = await admin.post('/api/inscripcion', { ...base(d, { correo: '' }), acepta_terminos: true });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal((await ficha(d)).terminos_medio, 'Hoja firmada en recepción');
  });

  it('sin código ni hoja firmada no se inscribe', async () => {
    const r = await admin.post('/api/inscripcion', base(dni()));
    assert.equal(r.status, 400);
    assert.match(r.datos.error, /aceptación de los términos/);
  });

  it('hoja para firmar, cartel con QR y enlace (solo con sesión)', async () => {
    const hoja = await admin.crudo('/api/inscripcion/terminos/pdf?modo=firma&nombre=Ana');
    assert.equal(hoja.headers.get('content-type'), 'application/pdf');
    assert.equal(Buffer.from(await hoja.arrayBuffer()).subarray(0, 4).toString(), '%PDF');
    const cartel = await admin.crudo('/api/inscripcion/terminos/cartel');
    assert.equal(cartel.headers.get('content-type'), 'application/pdf');
    const enlace = await admin.get('/api/inscripcion/terminos/enlace');
    assert.match(enlace.datos.url, /\/paginaweb\/pages\/terminos\.html$/);
    assert.equal(enlace.datos.local, true, 'en esta PC el QR apunta a localhost: se avisa');
    const anonimo = ctx.cliente();
    assert.equal((await anonimo.get('/api/inscripcion/terminos/enlace')).status, 401);
    assert.equal((await anonimo.post('/api/inscripcion/terminos/codigo', { correo: 'x@prueba.com' })).status, 401);
  });
});
