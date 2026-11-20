// "Mi perfil" de la clienta: paleta de la app, foto de perfil (la ve ella y recepción) y eliminar la cuenta como en
// Facebook (desactivada 30 días; si vuelve a ingresar la recupera; luego se borran sus datos y, si se inscribe de
// nuevo con el mismo DNI y correo, es una cuenta nueva sin historial).
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const { iniciar } = require('./helpers/entorno');

let ctx, admin;
const foto = () => sharp({ create: { width: 900, height: 600, channels: 3, background: '#d94f86' } }).jpeg().toBuffer();

before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
});
after(() => ctx.cerrar());

describe('Mi perfil: paleta y foto', () => {
  it('la paleta se guarda en su cuenta y el resumen la trae (rosa por defecto)', async () => {
    const c = await ctx.crearClienta({ conMembresia: true });
    const web = ctx.cliente();
    const r = await ctx.entrarMiCuenta(web, c.dni);
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.deepEqual(r.datos.perfil, { paleta: 'rosa', foto_version: null });
    assert.equal((await web.post('/api/publico/mi-cuenta/perfil/paleta', { paleta: 'verde-fosforescente' })).status, 400);
    const g = await web.post('/api/publico/mi-cuenta/perfil/paleta', { paleta: 'lila' });
    assert.equal(g.status, 200, JSON.stringify(g.datos));
    assert.equal((await web.get('/api/publico/mi-cuenta')).datos.perfil.paleta, 'lila');
    assert.equal((await ctx.cliente().post('/api/publico/mi-cuenta/perfil/paleta', { paleta: 'lila' })).status, 401, 'sin sesión no');
  });

  it('la foto se guarda cuadrada y sin metadatos; la ve ella y recepción; al quitarla deja de verse', async () => {
    const c = await ctx.crearClienta({ conMembresia: true });
    const web = ctx.cliente();
    await ctx.entrarMiCuenta(web, c.dni);
    const s = await web.binario('/api/publico/mi-cuenta/perfil/foto', await foto(), 'image/jpeg');
    assert.equal(s.status, 200, JSON.stringify(s.datos));
    assert.ok(s.datos.foto_version > 0);
    const suya = await web.crudo('/api/publico/mi-cuenta/perfil/foto');
    assert.equal(suya.status, 200);
    const meta = await sharp(Buffer.from(await suya.arrayBuffer())).metadata();
    assert.deepEqual([meta.width, meta.height, meta.exif], [512, 512, undefined]);
    // Recepción la ve en Clientes (y la lista trae su versión)
    assert.equal((await admin.crudo(`/api/clientes/${c.id}/foto`)).status, 200);
    const lista = await admin.get(`/api/clientes?pagina=1&por_pagina=5&resumen=1&q=${c.dni}`);
    assert.ok(lista.datos.filas[0].foto_version > 0);
    assert.equal((await ctx.cliente().crudo(`/api/clientes/${c.id}/foto`)).status, 401, 'sin sesión del personal no');
    // Quitarla: borra la imagen
    assert.equal((await web.post('/api/publico/mi-cuenta/perfil/foto/quitar')).status, 200);
    assert.equal((await web.crudo('/api/publico/mi-cuenta/perfil/foto')).status, 404);
    const [[f]] = await ctx.pool.query('SELECT foto, quitada_en FROM fotos_perfil WHERE cliente_id = ?', [c.id]);
    assert.equal(f.foto, null);
    assert.ok(f.quitada_en);
  });

  it('un archivo que no es imagen se rechaza', async () => {
    const c = await ctx.crearClienta();
    const web = ctx.cliente();
    await ctx.entrarMiCuenta(web, c.dni);
    assert.equal((await web.binario('/api/publico/mi-cuenta/perfil/foto', Buffer.alloc(500, 7), 'image/jpeg')).status, 400);
  });
});

describe('Eliminar la cuenta (30 días para arrepentirse)', () => {
  it('pide contraseña y la palabra ELIMINAR; luego la cuenta queda desactivada y la sesión se cierra', async () => {
    const c = await ctx.crearClienta({ conMembresia: true });
    const web = ctx.cliente();
    await ctx.entrarMiCuenta(web, c.dni);
    assert.equal((await web.post('/api/publico/mi-cuenta/eliminar', { password: 'Clave1234', confirmacion: 'si' })).status, 400);
    assert.equal((await web.post('/api/publico/mi-cuenta/eliminar', { password: 'otra', confirmacion: 'ELIMINAR' })).status, 403);
    const r = await web.post('/api/publico/mi-cuenta/eliminar', { password: 'Clave1234', confirmacion: 'eliminar' });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal(r.datos.dias, 30);
    assert.match(r.datos.se_borra_el, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal((await web.get('/api/publico/mi-cuenta')).status, 401, 'la sesión se cerró');
    const [[f]] = await ctx.pool.query('SELECT estado, eliminacion_pedida_en, documento FROM clientes WHERE id = ?', [c.id]);
    assert.equal(f.estado, 'Inactivo');
    assert.ok(f.eliminacion_pedida_en);
    assert.equal(f.documento, c.dni, 'todavía no se borra nada');
    // Recepción no puede inscribirla de nuevo mientras tanto: el mensaje explica qué hacer
    const ins = await admin.post('/api/clientes', { documento: c.dni, nombre: 'Clienta Prueba Nueva', telefono: '987654321' });
    assert.equal(ins.status, 409, JSON.stringify(ins.datos));
    assert.match(JSON.stringify(ins.datos), /pidió eliminar su cuenta/);
  });

  it('si vuelve a ingresar antes de los 30 días, recupera su cuenta tal cual', async () => {
    const c = await ctx.crearClienta({ conMembresia: true });
    const web = ctx.cliente();
    await ctx.entrarMiCuenta(web, c.dni);
    await web.post('/api/publico/mi-cuenta/eliminar', { password: 'Clave1234', confirmacion: 'ELIMINAR' });
    const otra = ctx.cliente();
    const r = await otra.post('/api/publico/mi-cuenta/ingresar', { usuario: c.dni, password: 'Clave1234' });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal(r.datos.cuenta_recuperada, true);
    assert.ok(r.datos.membresia, 'conserva su membresía');
    const [[f]] = await ctx.pool.query('SELECT estado, eliminacion_pedida_en FROM clientes WHERE id = ?', [c.id]);
    assert.deepEqual([f.estado, f.eliminacion_pedida_en], ['Activo', null]);
    // Con contraseña equivocada no se recupera
    await otra.post('/api/publico/mi-cuenta/eliminar', { password: 'Clave1234', confirmacion: 'ELIMINAR' });
    assert.equal((await ctx.cliente().post('/api/publico/mi-cuenta/ingresar', { usuario: c.dni, password: 'mala' })).status, 401);
    const [[g]] = await ctx.pool.query('SELECT estado FROM clientes WHERE id = ?', [c.id]);
    assert.equal(g.estado, 'Inactivo');
  });

  it('a los 30 días se borran sus datos; inscribirse de nuevo con el mismo DNI y correo crea una cuenta nueva sin historial', async () => {
    const c = await ctx.crearClienta({ conMembresia: true });
    const correo = `borrar.${c.dni}@prueba.com`;
    await ctx.pool.query('UPDATE clientes SET correo = ? WHERE id = ?', [correo, c.id]);
    const web = ctx.cliente();
    await ctx.entrarMiCuenta(web, c.dni);
    await web.binario('/api/publico/mi-cuenta/perfil/foto', await foto(), 'image/jpeg');
    await web.post('/api/publico/mi-cuenta/eliminar', { password: 'Clave1234', confirmacion: 'ELIMINAR' });
    const perfil = require('../src/services/perfilClientaService');
    assert.equal(await perfil.borrarVencidas() >= 0, true);
    let [[f]] = await ctx.pool.query('SELECT estado FROM clientes WHERE id = ?', [c.id]);
    assert.equal(f.estado, 'Inactivo', 'antes de los 30 días no se borra');
    await ctx.pool.query('UPDATE clientes SET eliminacion_pedida_en = NOW() - INTERVAL 31 DAY WHERE id = ?', [c.id]);
    assert.ok(await perfil.borrarVencidas() >= 1);
    [[f]] = await ctx.pool.query('SELECT nombre, documento, correo, telefono, estado, eliminado_en FROM clientes WHERE id = ?', [c.id]);
    assert.deepEqual([f.nombre, f.documento, f.correo, f.telefono, f.estado], ['Cuenta eliminada', null, null, null, 'Eliminado']);
    assert.ok(f.eliminado_en);
    const [[m]] = await ctx.pool.query("SELECT COUNT(*) AS n FROM clientes_membresias WHERE cliente_id = ? AND estado = 'Activa'", [c.id]);
    assert.equal(Number(m.n), 0, 'su membresía quedó cancelada');
    const [[fp]] = await ctx.pool.query('SELECT foto FROM fotos_perfil WHERE cliente_id = ?', [c.id]);
    assert.equal(fp.foto, null, 'la foto se borró');
    assert.equal((await ctx.cliente().post('/api/publico/mi-cuenta/ingresar', { usuario: c.dni, password: 'Clave1234' })).status, 401, 'ya no puede entrar');
    // Vuelve con los mismos datos: cuenta nueva, sin historial
    const ins = await admin.post('/api/clientes', { documento: c.dni, nombre: 'Clienta Prueba Regreso', telefono: '987654321', correo });
    assert.ok([200, 201].includes(ins.status), JSON.stringify(ins.datos));
    const [[nueva]] = await ctx.pool.query('SELECT id FROM clientes WHERE documento = ?', [c.dni]);
    assert.notEqual(nueva.id, c.id, 'es otro registro');
    const [[h]] = await ctx.pool.query('SELECT (SELECT COUNT(*) FROM clientes_membresias WHERE cliente_id = ?) AS membresias, (SELECT COUNT(*) FROM pagos WHERE cliente_id = ?) AS pagos', [nueva.id, nueva.id]);
    assert.deepEqual([Number(h.membresias), Number(h.pagos)], [0, 0], 'sin historial');
  });

  it('un pedido en camino impide eliminar la cuenta hasta que llegue', async () => {
    const c = await ctx.crearClienta();
    await ctx.pool.query("INSERT INTO ventas (cliente_id, total, entrega, tipo_entrega) VALUES (?, 10, 'En camino', 'Delivery')", [c.id]);
    const web = ctx.cliente();
    await ctx.entrarMiCuenta(web, c.dni);
    const r = await web.post('/api/publico/mi-cuenta/eliminar', { password: 'Clave1234', confirmacion: 'ELIMINAR' });
    assert.equal(r.status, 409);
    assert.match(r.datos.error, /pedido en camino/);
  });
});

// Pedido del 20/11/2026: la socia cambia su correo y su celular (el nombre y el DNI solo en recepción)
describe('Mi perfil: cambiar correo y celular', () => {
  it('cambia el celular directo; el correo nuevo pide el código; no acepta el de otra clienta; ve su DNI y nombre', async () => {
    const c = await ctx.crearClienta({ conMembresia: true });
    const otra = await ctx.crearClienta();
    await ctx.pool.query('UPDATE clientes SET correo = ?, telefono = ? WHERE id = ?', [`antes${c.dni}@gmail.com`, '987000111', c.id]);
    await ctx.pool.query('UPDATE clientes SET correo = ? WHERE id = ?', [`otra${otra.dni}@gmail.com`, otra.id]);
    const web = ctx.cliente();
    assert.equal((await ctx.entrarMiCuenta(web, c.dni)).status, 200);
    const yo = (await web.get('/api/publico/mi-cuenta')).datos;
    assert.equal(yo.documento, c.dni, 've su DNI');
    assert.ok(yo.nombre);

    assert.equal((await ctx.cliente().post('/api/publico/mi-cuenta/datos', { cliente_id: c.id, correo: 'x@gmail.com', telefono: '987000222' })).status, 401, 'sin sesión no');
    const malCel = await web.post('/api/publico/mi-cuenta/datos', { cliente_id: c.id, correo: `antes${c.dni}@gmail.com`, telefono: '12345' });
    assert.equal(malCel.status, 400);
    const cel = await web.post('/api/publico/mi-cuenta/datos', { cliente_id: c.id, correo: `antes${c.dni}@gmail.com`, telefono: '987000222' });
    assert.deepEqual([cel.status, cel.datos.celular, cel.datos.cambios], [200, '987000222', ['celular']]);

    const nuevo = `nuevo${c.dni}@gmail.com`;
    const sinCodigo = await web.post('/api/publico/mi-cuenta/datos', { cliente_id: c.id, correo: nuevo, telefono: '987000222' });
    assert.equal(sinCodigo.status, 403, 'el correo nuevo se confirma con un código');
    const ajeno = await web.post('/api/publico/mi-cuenta/datos', { cliente_id: c.id, correo: `otra${otra.dni}@gmail.com`, telefono: '987000222' });
    assert.equal(ajeno.status, 409, 'no puede usar el correo de otra clienta');

    await web.post('/api/publico/correo/codigo', { correo: nuevo });
    const v = (await web.post('/api/publico/correo/verificar', { correo: nuevo, codigo: '123456' })).datos.verificacion;
    const ok = await web.post('/api/publico/mi-cuenta/datos', { cliente_id: c.id, correo: nuevo, telefono: '987000222', verificacion: v });
    assert.equal(ok.status, 200, JSON.stringify(ok.datos));
    const [[fila]] = await ctx.pool.query('SELECT correo, telefono, documento, nombre, correo_verificado FROM clientes WHERE id = ?', [c.id]);
    assert.deepEqual([fila.correo, fila.telefono, fila.documento, !!fila.correo_verificado], [nuevo, '987000222', c.dni, true]);
    // Nombre y DNI no cambian aunque se manden
    await web.post('/api/publico/mi-cuenta/datos', { cliente_id: c.id, correo: nuevo, telefono: '987000222', nombre: 'Otra Persona', documento: '11111111' });
    const [[igual]] = await ctx.pool.query('SELECT nombre, documento FROM clientes WHERE id = ?', [c.id]);
    assert.deepEqual([igual.nombre, igual.documento], [fila.nombre, c.dni]);
  });
});
