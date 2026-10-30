// Huella con el lector del equipo (WebAuthn): registro real en Clientes e Inscripción y asistencia con esa huella.
// Usa un lector de mentira por software (helpers/lectorHuella.js) con criptografía real.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');
const { crearLector, registrarHuella } = require('./helpers/lectorHuella');

let ctx, admin;
before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
});
after(() => ctx.cerrar());

async function clientaConAutorizacion() {
  const c = await ctx.crearClienta();
  await ctx.pool.query('UPDATE clientes SET consentimiento_biometrico = 1 WHERE id = ?', [c.id]);
  return c;
}
const huellasDe = async (id) => (await ctx.pool.query('SELECT * FROM credenciales_huella_clientes WHERE cliente_id = ?', [id]))[0];

describe('Registrar la huella de una clienta', () => {
  it('se guarda la llave pública del lector (nada de huellas simuladas)', async () => {
    const c = await clientaConAutorizacion();
    const { opciones, respuesta, lector } = await registrarHuella(admin, ctx.base, `/api/clientes/${c.id}/huellas`);
    assert.equal(opciones.datos.authenticatorSelection.userVerification, 'required', 'el lector debe comprobar la huella');
    assert.equal(respuesta.status, 200, JSON.stringify(respuesta.datos));
    const [h] = await huellasDe(c.id);
    assert.equal(h.credential_id, lector.id);
    assert.ok(h.public_key.length > 40 && !/simulated/.test(h.public_key));
  });

  it('una respuesta inventada o repetida se rechaza', async () => {
    const c = await clientaConAutorizacion();
    const sinPedir = await admin.post(`/api/clientes/${c.id}/huellas`, crearLector().registrar({ challenge: 'x', rp: { id: 'localhost' } }, ctx.base));
    assert.equal(sinPedir.status, 400, 'sin pedirla antes al lector');
    const o = await admin.post(`/api/clientes/${c.id}/huellas/opciones`, {});
    const otroDesafio = crearLector().registrar({ ...o.datos, challenge: 'desafio-falso' }, ctx.base);
    assert.equal((await admin.post(`/api/clientes/${c.id}/huellas`, otroDesafio)).status, 400, 'firmada para otro desafío');
    assert.equal((await huellasDe(c.id)).length, 0);
  });
});

describe('Marcar asistencia con la huella', () => {
  it('el lector firma y el servidor reconoce a la clienta', async () => {
    const c = await clientaConAutorizacion();
    const { lector } = await registrarHuella(admin, ctx.base, `/api/clientes/${c.id}/huellas`);
    const o = await admin.post('/api/webauthn/clientes/login-options', {});
    assert.equal(o.status, 200);
    const r = await admin.post('/api/webauthn/clientes/login-verify', lector.firmar(o.datos, ctx.base));
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal(r.datos.cliente_id, c.id);
    // El mismo desafío no sirve dos veces
    assert.notEqual((await admin.post('/api/webauthn/clientes/login-verify', lector.firmar(o.datos, ctx.base))).status, 200);
  });

  it('una huella que no está registrada no reconoce a nadie', async () => {
    const o = await admin.post('/api/webauthn/clientes/login-options', {});
    const r = await admin.post('/api/webauthn/clientes/login-verify', crearLector().firmar(o.datos, ctx.base));
    assert.equal(r.status, 404);
  });
});

describe('Huella en Inscripción', () => {
  it('se lee antes de guardar y solo se asocia a la clienta del mismo DNI', async () => {
    const { respuesta } = await registrarHuella(admin, ctx.base, '/api/inscripcion/huella', { documento: '71111111', nombre: 'Otra Persona' });
    assert.equal(respuesta.status, 200);
    const [[plan]] = await ctx.pool.query("SELECT nombre FROM membresias WHERE estado = 'Activo' LIMIT 1");
    const documento = String(72000000 + Math.floor(Math.random() * 999999));
    const r = await admin.post('/api/inscripcion', { documento, nombre: 'Distinto Dni', fecha_nacimiento: '1995-05-05', acepta_terminos: true, membresia_tipo: plan.nombre, metodo_pago: 'Efectivo' });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal((await huellasDe(r.datos.cliente_id)).length, 0, 'la huella era de otro DNI');
  });

  it('sin DNI escrito no se pide la huella', async () => {
    assert.equal((await admin.post('/api/inscripcion/huella/opciones', { nombre: 'Sin Dni' })).status, 400);
  });
});
