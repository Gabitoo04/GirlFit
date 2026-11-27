// No duplicar lo que se borró: crear algo con el mismo nombre que uno ELIMINADO lo reutiliza (borrado lógico), y con uno
// vivo se avisa. Rutinas, membresías, productos, sedes y usuarios del personal.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx, admin;
before(async () => { ctx = await iniciar(); admin = await ctx.cliente().login('admin'); });
after(() => ctx.cerrar());

const sufijo = () => `${Date.now()}${Math.floor(Math.random() * 1000)}`;
const ok = (r) => assert.ok([200, 201].includes(r.status), JSON.stringify(r.datos));
const contar = async (tabla, nombre) => Number((await ctx.pool.query(`SELECT COUNT(*) n FROM ?? WHERE nombre = ?`, [tabla, nombre]))[0][0].n);

describe('Reutilizar lo eliminado en vez de duplicar', () => {
  it('rutina: eliminar y crear otra con el mismo nombre reactiva la misma; con una viva avisa', async () => {
    const nombre = `Rutina Repetida ${sufijo()}`;
    const cuerpo = { nombre, dias_semana: 'Lunes', grupos_musculares: 'Piernas', ejercicios: '[]', estado: 'Activa' };
    const a = await admin.post('/api/rutinas', cuerpo); ok(a);
    assert.equal((await admin.post('/api/rutinas', cuerpo)).status, 409, 'con una viva se avisa');
    assert.equal((await admin.del(`/api/rutinas/${a.datos.id}`)).status, 200);
    const b = await admin.post('/api/rutinas', { ...cuerpo, nombre: `  ${nombre.toUpperCase()} `, grupos_musculares: 'Glúteos' }); ok(b);
    assert.equal(b.datos.id, a.datos.id, 'es la misma rutina');
    assert.equal(b.datos.recuperada, true);
    const [[r]] = await ctx.pool.query('SELECT estado, grupos_musculares FROM rutinas WHERE id = ?', [a.datos.id]);
    assert.deepEqual(r, { estado: 'Activa', grupos_musculares: 'Glúteos' }, 'activa y con los datos nuevos');
  });

  it('membresía y producto: reutilizan el eliminado', async () => {
    const m = `Membresía Repetida ${sufijo()}`;
    const m1 = await admin.post('/api/catalogo', { nombre: m, precio: 50, duracion_dias: 30 }); ok(m1);
    assert.equal((await admin.del(`/api/catalogo/${m1.datos.id}`)).status, 200);
    ok(await admin.post('/api/catalogo', { nombre: m, precio: 60, duracion_dias: 30 }));
    assert.equal(await contar('membresias', m), 1, 'una sola membresía con ese nombre');
    await ctx.pool.query("UPDATE membresias SET estado = 'Eliminado' WHERE nombre = ?", [m]); // no queda en la web de otras pruebas

    const p = `Producto Repetido ${sufijo()}`;
    const p1 = await admin.post('/api/productos', { nombre: p, precio: 10, stock: 5, categoria: 'Accesorios' }); ok(p1);
    assert.equal((await admin.post('/api/productos', { nombre: p, precio: 12, stock: 5, categoria: 'Accesorios' })).status, 409);
    assert.equal((await admin.del(`/api/productos/${p1.datos.id}`)).status, 200);
    ok(await admin.post('/api/productos', { nombre: p, precio: 12, stock: 5, categoria: 'Accesorios' }));
    assert.equal(await contar('productos', p), 1, 'un solo producto con ese nombre');
    const [[x]] = await ctx.pool.query('SELECT estado, precio FROM productos WHERE nombre = ?', [p]);
    assert.equal(x.estado, 'Activo');
    assert.equal(Number(x.precio), 12);
    await ctx.pool.query("UPDATE productos SET estado = 'Eliminado' WHERE nombre = ?", [p]);
  });

  it('sede: reutiliza la eliminada', async () => {
    const s = `Sede Repetida ${sufijo()}`;
    const s1 = await admin.post('/api/sedes', { nombre: s, direccion: 'Av. Prueba 123' }); ok(s1);
    assert.equal((await admin.del(`/api/sedes/${s1.datos.id}`)).status, 200);
    const s2 = await admin.post('/api/sedes', { nombre: s, direccion: 'Av. Nueva 456' }); ok(s2);
    assert.equal(s2.datos.id, s1.datos.id);
    assert.equal(await contar('sedes', s), 1);
    await ctx.pool.query("UPDATE sedes SET estado = 'Eliminado' WHERE nombre = ?", [s]);
  });

  it('usuario del personal: el que vuelve con el mismo correo reutiliza su registro', async () => {
    const correo = `vuelve.${sufijo()}@prueba.com`;
    const u1 = await admin.post('/api/usuarios', { nombre: 'Rosa Vuelve', correo, password: 'Clave12345', perfil: 'Recepcionista' }); ok(u1);
    const id = u1.datos.data.id;
    assert.equal((await admin.del(`/api/usuarios/${id}`)).status, 200);
    ok(await admin.post('/api/usuarios', { nombre: 'Rosa Vuelve', correo, password: 'Otra12345', perfil: 'Recepcionista' }));
    const [filas] = await ctx.pool.query('SELECT id, estado FROM usuarios WHERE correo = ?', [correo]);
    assert.equal(filas.length, 1, 'un solo usuario con ese correo');
    assert.equal(filas[0].estado, 'Activo');
  });
});
