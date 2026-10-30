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
