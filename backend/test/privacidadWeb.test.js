// La página web no revela quién es socia y no se puede usar para mandar correos sin límite.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { iniciar } = require('./helpers/entorno');

let ctx, web, plan, producto;
const dniNuevo = () => String(77000000 + Math.floor(Math.random() * 999999));
const correoNuevo = () => `priv${Date.now()}${Math.floor(Math.random() * 1000)}@gmail.com`;

before(async () => {
  ctx = await iniciar();
  web = ctx.cliente();
  [[plan]] = await ctx.pool.query("SELECT id FROM membresias WHERE estado = 'Activo' ORDER BY id LIMIT 1");
  [[producto]] = await ctx.pool.query("SELECT id FROM productos WHERE estado = 'Activo' AND stock > 0 ORDER BY id LIMIT 1");
});
after(() => ctx.cerrar());

// Misma respuesta (estado y mensaje) para un DNI de socia y uno que no existe
function iguales(a, b) {
  assert.equal(a.status, b.status, `${JSON.stringify(a.datos)} vs ${JSON.stringify(b.datos)}`);
  assert.equal(a.datos.error, b.datos.error);
}

describe('La web no revela si un DNI es socia', () => {
  let socia;
  before(async () => {
    const c = await ctx.crearClienta({ conMembresia: true });
    [[socia]] = await ctx.pool.query('SELECT documento FROM clientes WHERE id = ?', [c.id]);
  });

  it('inscripción sin correo verificado: igual para socia y desconocida', async () => {
    const datos = (documento) => ({ documento, nombre: 'Prueba Privacidad', telefono: '912345678', correo: correoNuevo(), plan_id: plan.id, acepta_terminos: true, fecha_nacimiento: '1995-05-05', token: 'x', clave: crypto.randomUUID() });
    const deSocia = await web.post('/api/publico/inscripcion', datos(socia.documento));
    const deNueva = await web.post('/api/publico/inscripcion', datos(dniNuevo()));
    iguales(deSocia, deNueva);
    assert.equal(deSocia.status, 403, 'pide verificar el correo');
  });

  it('tienda sin correo verificado: igual para socia y desconocida', async (t) => {
    if (!producto) return t.skip('sin productos con stock');
    const datos = (documento) => ({ documento, nombre: 'Prueba Privacidad', telefono: '934567890', correo: correoNuevo(), carrito: [{ id: producto.id, cantidad: 1 }], token: 'x', clave: crypto.randomUUID() });
    iguales(await web.post('/api/publico/pedido', datos(socia.documento)), await web.post('/api/publico/pedido', datos(dniNuevo())));
  });
});

describe('Topes de códigos por correo', () => {
  const verificacion = require('../src/services/verificacionCorreoService');
  function conLimites(valores, fn) {
    const antes = {};
    for (const [k, v] of Object.entries(valores)) { antes[k] = process.env[k]; process.env[k] = String(v); }
    return fn().finally(() => { for (const [k, v] of Object.entries(antes)) process.env[k] = v; });
  }
  const hechosEnLaHora = async (ip = null) => Number((await ctx.pool.query(
    'SELECT COUNT(*) AS n, SUM(ip = ?) AS de_ip FROM verificaciones_correo WHERE creado_en > NOW() - INTERVAL 1 HOUR', [ip]))[0][0][ip ? 'de_ip' : 'n'] || 0);

  it('desde una conexión de la web, hasta el tope por hora (la recepción no cuenta)', async () => {
    const ip = `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
    await conLimites({ WEB_LIMITE_CORREOS_IP: 3 }, async () => {
      for (let i = 0; i < 3; i++) await verificacion.solicitar(correoNuevo(), ip, { publico: true });
      await assert.rejects(verificacion.solicitar(correoNuevo(), ip, { publico: true }), /desde tu conexión/);
      await verificacion.solicitar(correoNuevo(), ip); // recepción (misma conexión del gimnasio): sigue enviando
    });
    assert.equal(await hechosEnLaHora(ip), 4);
  });

  it('en total, hasta el tope por hora', async () => {
    const hechos = await hechosEnLaHora();
    await conLimites({ WEB_LIMITE_CORREOS_HORA: hechos + 1 }, async () => {
      await verificacion.solicitar(correoNuevo());
      await assert.rejects(verificacion.solicitar(correoNuevo()), /no podemos enviar más códigos/);
    });
  });

  it('dos pedidos a la vez para el mismo correo mandan un solo código', async () => {
    const correo = correoNuevo();
    const rs = await Promise.allSettled([verificacion.solicitar(correo), verificacion.solicitar(correo)]);
    assert.equal(rs.filter(r => r.status === 'fulfilled').length, 1);
    const [[{ n }]] = await ctx.pool.query('SELECT COUNT(*) AS n FROM verificaciones_correo WHERE correo = ?', [correo]);
    assert.equal(n, 1);
  });
});

describe('Clienta dada de baja que vuelve por la web', () => {
  const vencimiento = () => `12/${String((new Date().getFullYear() + 3) % 100).padStart(2, '0')}`;
  async function token() {
    const r = await web.post('/api/publico/pasarela/tokenizar', { metodo: 'Tarjeta', numero: '4111111111111111', vencimiento: vencimiento(), cvv: '123' });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    return r.datos.token;
  }
  async function verificar(correo) {
    assert.equal((await web.post('/api/publico/correo/codigo', { correo })).status, 200);
    const v = await web.post('/api/publico/correo/verificar', { correo, codigo: '123456' });
    assert.equal(v.status, 200, JSON.stringify(v.datos));
    return v.datos.verificacion;
  }
  // Clienta con historial que luego se eliminó
  async function eliminada() {
    const c = await ctx.crearClienta({ conMembresia: true });
    const correo = correoNuevo();
    await ctx.pool.query("UPDATE clientes SET correo = ?, estado = 'Eliminado' WHERE id = ?", [correo, c.id]);
    const [[f]] = await ctx.pool.query('SELECT documento FROM clientes WHERE id = ?', [c.id]);
    return { id: c.id, documento: f.documento, correo };
  }
  const estado = async (id) => (await ctx.pool.query('SELECT estado FROM clientes WHERE id = ?', [id]))[0][0].estado;
  const transacciones = async (k) => (await ctx.pool.query('SELECT id FROM transacciones_pasarela WHERE clave_idempotencia = ?', [k]))[0].length;

  it('con su DNI pero otro correo y sin su celular: la manda a recepción, sin cobrar ni reactivarla', async () => {
    const e = await eliminada();
    const correo = correoNuevo(), k = crypto.randomUUID();
    const r = await web.post('/api/publico/inscripcion', { documento: e.documento, nombre: 'Otra Persona', telefono: '912345678', correo, verificacion: await verificar(correo), plan_id: plan.id, acepta_terminos: true, fecha_nacimiento: '1995-05-05', token: await token(), clave: k });
    assert.equal(r.status, 409, JSON.stringify(r.datos));
    assert.match(r.datos.error, /recepción/);
    assert.equal(await transacciones(k), 0, 'no se cobró');
    assert.equal(await estado(e.id), 'Eliminado');
  });

  it('inscripción web con su correo y otro DNI: tampoco', async () => {
    const e = await eliminada();
    const r = await web.post('/api/publico/inscripcion', { documento: dniNuevo(), nombre: 'Otra Persona', telefono: '912345678', correo: e.correo, verificacion: await verificar(e.correo), plan_id: plan.id, acepta_terminos: true, fecha_nacimiento: '1995-05-05', token: await token(), clave: crypto.randomUUID() });
    assert.equal(r.status, 409, JSON.stringify(r.datos));
    assert.equal(await estado(e.id), 'Eliminado');
  });

  it('compra en la tienda con su DNI y otro correo: tampoco', async (t) => {
    if (!producto) return t.skip('sin productos con stock');
    const e = await eliminada();
    const correo = correoNuevo(), k = crypto.randomUUID();
    const r = await web.post('/api/publico/pedido', { documento: e.documento, nombre: 'Otra Persona', telefono: '934567890', correo, verificacion: await verificar(correo), carrito: [{ id: producto.id, cantidad: 1 }], token: await token(), clave: k });
    assert.equal(r.status, 409, JSON.stringify(r.datos));
    assert.equal(await transacciones(k), 0, 'no se cobró');
    assert.equal(await estado(e.id), 'Eliminado');
  });

  it('con su MISMO DNI y su MISMO correo (verificado): se reactiva sola, sin su biometría anterior', async () => {
    const e = await eliminada();
    await ctx.pool.query("INSERT INTO patrones_faciales (cliente_id, modelo, origen, descriptor) VALUES (?, 'arcface_mbf', 'registro', ?)", [e.id, Buffer.alloc(2048)]);
    await ctx.pool.query('UPDATE clientes SET consentimiento_biometrico = 1 WHERE id = ?', [e.id]);
    const r = await web.post('/api/publico/inscripcion', { documento: e.documento, nombre: 'Vuelve Sola', telefono: '912345678', correo: e.correo, verificacion: await verificar(e.correo), plan_id: plan.id, acepta_terminos: true, fecha_nacimiento: '1995-05-05', token: await token(), clave: crypto.randomUUID() });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const [[c]] = await ctx.pool.query('SELECT estado, consentimiento_biometrico FROM clientes WHERE id = ?', [e.id]);
    assert.equal(c.estado, 'Activo', 'es el mismo registro, reactivado');
    assert.equal(c.consentimiento_biometrico, 0, 'la autorización se vuelve a pedir en recepción');
    const [[{ n }]] = await ctx.pool.query('SELECT COUNT(*) AS n FROM patrones_faciales WHERE cliente_id = ?', [e.id]);
    assert.equal(n, 0, 'su rostro anterior no vuelve');
  });

  it('con su DNI, un correo NUEVO y su MISMO celular: vuelve sola, cambia el correo y avisa al anterior', async () => {
    const e = await eliminada();
    await ctx.pool.query("UPDATE clientes SET telefono = '987654321' WHERE id = ?", [e.id]);
    await ctx.pool.query("INSERT INTO mi_cuenta_dispositivos (token_hash, documento, contacto, vence_en) VALUES (SHA2(?, 256), ?, ?, NOW() + INTERVAL 30 DAY)", [crypto.randomUUID(), e.documento, e.correo]);
    const email = require('../src/services/emailService');
    const nuevo = correoNuevo();
    const r = await web.post('/api/publico/inscripcion', { documento: e.documento, nombre: 'Vuelve Con Otro Correo', telefono: '987654321', correo: nuevo, verificacion: await verificar(nuevo), plan_id: plan.id, acepta_terminos: true, fecha_nacimiento: '1995-05-05', token: await token(), clave: crypto.randomUUID() });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const [[c]] = await ctx.pool.query('SELECT estado, correo FROM clientes WHERE id = ?', [e.id]);
    assert.equal(c.estado, 'Activo');
    assert.equal(c.correo, nuevo, 'el correo anterior se reemplazó');
    await new Promise(res => setTimeout(res, 50));
    assert.ok((email.enviados || []).some(m => m.to === e.correo && /otro correo/.test(m.subject)), 'avisa al correo anterior');
    const [[{ n }]] = await ctx.pool.query('SELECT COUNT(*) AS n FROM mi_cuenta_dispositivos WHERE documento = ?', [e.documento]);
    assert.equal(n, 0, 'se cierran las sesiones guardadas de Mi cuenta');
  });

  it('con un celular distinto, o si el correo nuevo ya es de otra clienta: recepción', async () => {
    const e = await eliminada();
    await ctx.pool.query("UPDATE clientes SET telefono = '987654322' WHERE id = ?", [e.id]);
    const otroCel = correoNuevo();
    const a = await web.post('/api/publico/inscripcion', { documento: e.documento, nombre: 'Otra Persona', telefono: '911111111', correo: otroCel, verificacion: await verificar(otroCel), plan_id: plan.id, acepta_terminos: true, fecha_nacimiento: '1995-05-05', token: await token(), clave: crypto.randomUUID() });
    assert.equal(a.status, 409);
    const activa = await ctx.crearClienta();
    const ajeno = correoNuevo();
    await ctx.pool.query('UPDATE clientes SET correo = ? WHERE id = ?', [ajeno, activa.id]);
    const b = await web.post('/api/publico/inscripcion', { documento: e.documento, nombre: 'Otra Persona', telefono: '987654322', correo: ajeno, verificacion: await verificar(ajeno), plan_id: plan.id, acepta_terminos: true, fecha_nacimiento: '1995-05-05', token: await token(), clave: crypto.randomUUID() });
    assert.equal(b.status, 409);
    assert.equal(await estado(e.id), 'Eliminado');
  });

  it('en la tienda, con su mismo DNI y correo, también vuelve sola', async (t) => {
    if (!producto) return t.skip('sin productos con stock');
    const e = await eliminada();
    const r = await web.post('/api/publico/pedido', { documento: e.documento, nombre: 'Vuelve Comprando', telefono: '934567890', correo: e.correo, verificacion: await verificar(e.correo), carrito: [{ id: producto.id, cantidad: 1 }], token: await token(), clave: crypto.randomUUID() });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal(await estado(e.id), 'Activo');
  });

  it('en recepción sí se reactiva (el personal ve su DNI)', async () => {
    const e = await eliminada();
    const admin = await ctx.cliente().login('admin');
    const r = await admin.post('/api/clientes', { documento: e.documento, nombres: 'Vuelve', apellidos: 'Al Gimnasio', telefono: '956789012' });
    assert.ok(r.status < 300, JSON.stringify(r.datos));
    assert.equal(await estado(e.id), 'Activo');
  });
});

describe('Nombres que no son los del DNI (se comparan con RENIEC)', () => {
  const originalFetch = global.fetch;
  const vencimiento = () => `12/${String((new Date().getFullYear() + 3) % 100).padStart(2, '0')}`;
  let respuesta = null;
  before(() => {
    process.env.FACTILIZA_TOKEN = 'prueba';
    // Proveedor de RENIEC simulado: el resto de peticiones (al servidor de pruebas) siguen igual
    global.fetch = async (url, op) => {
      if (!String(url).includes('factiliza')) return originalFetch(url, op);
      return new Response(JSON.stringify(respuesta.body), { status: respuesta.status, headers: { 'content-type': 'application/json' } });
    };
  });
  after(() => { global.fetch = originalFetch; process.env.FACTILIZA_TOKEN = ''; });
  const oficial = (nombres, paterno, materno, fecha = '1995-05-05') =>
    ({ status: 200, body: { success: true, data: { numero: 'x', nombres, apellido_paterno: paterno, apellido_materno: materno, fecha_nacimiento: fecha } } });
  async function inscribir(d) {
    const correo = correoNuevo();
    assert.equal((await web.post('/api/publico/correo/codigo', { correo })).status, 200);
    const verificacion = (await web.post('/api/publico/correo/verificar', { correo, codigo: '123456' })).datos.verificacion;
    const t = (await web.post('/api/publico/pasarela/tokenizar', { metodo: 'Tarjeta', numero: '4111111111111111', vencimiento: vencimiento(), cvv: '123' })).datos.token;
    return web.post('/api/publico/inscripcion', { telefono: '912345678', correo, verificacion, plan_id: plan.id, acepta_terminos: true, fecha_nacimiento: '1995-05-05', token: t, clave: crypto.randomUUID(), ...d });
  }

  it('nombres inventados para un DNI real: se rechaza sin decir el nombre verdadero', async () => {
    respuesta = oficial('MARÍA JOSÉ', 'QUISPE', 'HUAMÁN');
    const r = await inscribir({ documento: dniNuevo(), nombres: 'Lucía', apellidos: 'Ramos Pérez' });
    assert.equal(r.status, 400, JSON.stringify(r.datos));
    assert.match(r.datos.error, /no coinciden con tu DNI/);
    assert.doesNotMatch(JSON.stringify(r.datos), /QUISPE|MAR[IÍ]A/i, 'no revela el nombre oficial');
  });

  it('los nombres del DNI pasan aunque cambien tildes, mayúsculas o falte el segundo nombre', async () => {
    respuesta = oficial('MARÍA JOSÉ', 'QUISPE', 'HUAMÁN');
    const documento = dniNuevo();
    const r = await inscribir({ documento, nombres: 'maria', apellidos: 'Quispe' });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const [[c]] = await ctx.pool.query('SELECT nombre, nombre_verificado FROM clientes WHERE documento = ?', [documento]);
    assert.equal(c.nombre_verificado, 1, 'se guarda el nombre oficial');
    assert.match(c.nombre, /QUISPE/i);
  });

  it('fecha de nacimiento distinta a la del DNI, o DNI que no existe: se rechaza', async () => {
    respuesta = oficial('MARÍA JOSÉ', 'QUISPE', 'HUAMÁN', '1990-01-01');
    const r = await inscribir({ documento: dniNuevo(), nombres: 'María José', apellidos: 'Quispe Huamán' });
    assert.equal(r.status, 400);
    assert.match(r.datos.error, /fecha de nacimiento/);
    respuesta = { status: 404, body: { success: false } };
    const r2 = await inscribir({ documento: dniNuevo(), nombres: 'María José', apellidos: 'Quispe Huamán' });
    assert.equal(r2.status, 400);
    assert.match(r2.datos.error, /no figura en RENIEC/);
  });

  it('se revisa con RENIEC ANTES de pedir la tarjeta (sin cobrar nada)', async () => {
    respuesta = oficial('MARÍA JOSÉ', 'QUISPE', 'HUAMÁN');
    const correo = correoNuevo();
    await web.post('/api/publico/correo/codigo', { correo });
    const verificacion = (await web.post('/api/publico/correo/verificar', { correo, codigo: '123456' })).datos.verificacion;
    const base = { telefono: '912345678', correo, verificacion, plan_id: plan.id, acepta_terminos: true, fecha_nacimiento: '1995-05-05' };
    const documento = dniNuevo();
    const mal = await web.post('/api/publico/inscripcion/revisar', { ...base, documento, nombres: 'Lucía', apellidos: 'Ramos Pérez' });
    assert.equal(mal.status, 400);
    assert.match(mal.datos.error, /no coinciden con tu DNI/);
    const ok = await web.post('/api/publico/inscripcion/revisar', { ...base, documento, nombres: 'María', apellidos: 'Quispe' });
    assert.equal(ok.status, 200, JSON.stringify(ok.datos));
    const [[{ n }]] = await ctx.pool.query('SELECT COUNT(*) n FROM clientes WHERE documento = ?', [documento]);
    assert.equal(n, 0, 'revisar no registra ni cobra nada');
    const sinVerificar = await web.post('/api/publico/inscripcion/revisar', { ...base, verificacion: undefined, documento, nombres: 'María', apellidos: 'Quispe' });
    assert.equal(sinVerificar.status, 403, 'sin el correo verificado no responde (no revela quién es socia)');
  });

  it('si RENIEC no responde, no se bloquea la inscripción', async () => {
    respuesta = { status: 500, body: {} };
    const r = await inscribir({ documento: dniNuevo(), nombres: 'Lucía', apellidos: 'Ramos Pérez' });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
  });
});
