// Validación de datos de personas: reglas (unidad) y su aplicación en Clientes, Inscripción y Usuarios.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const v = require('../src/utils/validar');
const { iniciar } = require('./helpers/entorno');

let ctx, admin, plan;
const dniNuevo = () => String(75000000 + Math.floor(Math.random() * 999999));

before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  [[plan]] = await ctx.pool.query("SELECT nombre FROM membresias WHERE estado = 'Activo' LIMIT 1");
});
after(() => ctx.cerrar());

describe('Reglas', () => {
  it('DNI: 8 dígitos', () => {
    assert.equal(v.dni(' 7123 4567 '), '71234567');
    for (const malo of ['1234567', '123456789', 'abcdefgh']) assert.throws(() => v.dni(malo), /8 dígitos/);
    assert.throws(() => v.dni(''), /obligatorio/);
    assert.equal(v.dni('', { obligatorio: false }), null);
  });

  it('celular: 9 dígitos empezando en 9, acepta +51 y espacios', () => {
    assert.equal(v.celular('987 654 321'), '987654321');
    assert.equal(v.celular('+51 987654321'), '987654321');
    for (const malo of ['87654321', '887654321', '98765432a']) assert.throws(() => v.celular(malo), /9 dígitos/);
    assert.equal(v.celular(''), null);
  });

  it('correo con dominio válido, se guarda en minúsculas', () => {
    assert.equal(v.correo(' Ana.Perez@Gmail.COM '), 'ana.perez@gmail.com');
    for (const malo of ['irvin@eduardo', 'sin-arroba.com', 'a@b.c', 'a b@gmail.com']) assert.throws(() => v.correo(malo), /no es válido/);
  });

  it('nombre: solo letras (con tildes, ñ, apóstrofo y guion)', () => {
    assert.equal(v.nombrePersona('  María   José  Ñahui-D\'Angelo '), "María José Ñahui-D'Angelo");
    for (const malo of ['Ana123', '<script>', 'Jo', '@@@']) assert.throws(() => v.nombrePersona(malo));
  });
});

describe('Clientes', () => {
  const base = () => ({ documento: dniNuevo(), nombre: 'Clienta Válida', telefono: '987654321', correo: `valida${Date.now()}@gmail.com`, direccion: 'Av. Lima 123' });

  it('rechaza DNI, celular, correo o nombre inválidos con un mensaje claro', async () => {
    const casos = [
      [{ documento: '123' }, /DNI/],
      [{ telefono: '12345' }, /teléfono/],
      [{ correo: 'ana@correo' }, /correo/],
      [{ nombre: 'Ana 123' }, /nombre/]
    ];
    for (const [cambio, mensaje] of casos) {
      const r = await admin.post('/api/clientes', { ...base(), ...cambio });
      assert.equal(r.status, 400, JSON.stringify(cambio));
      assert.match(r.datos.error, mensaje);
    }
  });

  it('guarda los datos limpios (espacios, +51, correo en minúsculas)', async () => {
    const d = { ...base(), nombre: '  Lucía   Ramos ', telefono: '+51 912 345 678', correo: `LUCIA.${Date.now()}@Gmail.com` };
    const r = await admin.post('/api/clientes', d);
    assert.equal(r.status, 201, JSON.stringify(r.datos));
    const [[c]] = await ctx.pool.query('SELECT nombre, telefono, correo FROM clientes WHERE id = ?', [r.datos.data.id]);
    assert.equal(c.nombre, 'Lucía Ramos');
    assert.equal(c.telefono, '912345678');
    assert.equal(c.correo, d.correo.toLowerCase());
  });

  it('al editar también valida', async () => {
    const r = await admin.post('/api/clientes', base());
    const e = await admin.put(`/api/clientes/${r.datos.data.id}`, { ...base(), documento: r.datos.data.documento, correo: 'malo@x' });
    assert.equal(e.status, 400);
  });
});

describe('Inscripción y Usuarios', () => {
  it('inscripción con celular inválido se rechaza', async () => {
    const r = await admin.post('/api/inscripcion', { documento: dniNuevo(), nombre: 'Nueva Socia', telefono: '12', membresia_tipo: plan.nombre, metodo_pago: 'Efectivo' });
    assert.equal(r.status, 400);
    assert.match(r.datos.error, /teléfono/);
  });

  it('inscripción web con datos inválidos se rechaza antes de cobrar', async () => {
    const [[p]] = await ctx.pool.query("SELECT id FROM membresias WHERE estado = 'Activo' LIMIT 1");
    const r = await ctx.cliente().post('/api/publico/inscripcion', { documento: '12', nombre: 'Nueva Socia', telefono: '912345678', correo: 'nueva@gmail.com', plan_id: p.id, acepta_terminos: true, token: 'x', clave: 'clave-de-prueba-123456' });
    assert.equal(r.status, 400);
    const [[{ n }]] = await ctx.pool.query("SELECT COUNT(*) n FROM transacciones_pasarela WHERE clave_idempotencia = 'clave-de-prueba-123456'");
    assert.equal(n, 0);
  });

  it('usuario del staff: correo y DNI se validan', async () => {
    const base = { nombre: 'Staff Prueba', correo: `staff${Date.now()}@girlfit.pe`, perfil: 'Recepcionista', password: 'Clave12345', dni: '45678912' };
    assert.equal((await admin.post('/api/usuarios', { ...base, correo: 'staff@sin' })).status, 400);
    assert.equal((await admin.post('/api/usuarios', { ...base, dni: '123' })).status, 400);
    const ok = await admin.post('/api/usuarios', base);
    assert.equal(ok.status, 201, JSON.stringify(ok.datos));
  });
});
