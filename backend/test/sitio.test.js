// Módulos Sedes y Entrenadoras: administración en el sistema y publicación en la web.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx, admin, recepcion, web;
before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  recepcion = await ctx.cliente().login('recepcion');
  web = ctx.cliente();
});
after(() => ctx.cerrar());

describe('Sedes', () => {
  it('crear, validar, publicar solo las activas y eliminar', async () => {
    assert.equal((await admin.post('/api/sedes', { nombre: 'Sin dirección' })).status, 400);
    assert.equal((await admin.post('/api/sedes', { nombre: 'Sede X', direccion: 'Av. 1', latitud: 200 })).status, 400);
    const s = await admin.post('/api/sedes', { nombre: 'Sede Prueba Surco', direccion: 'Av. Primavera 100, Surco', horario: 'Lun-Sáb 6am-10pm', telefono: '987654321', latitud: -12.13, longitud: -76.99 });
    assert.equal(s.status, 201, JSON.stringify(s.datos));
    const oculta = await admin.post('/api/sedes', { nombre: 'Sede Inactiva', direccion: 'Av. 2', estado: 'Inactivo' });
    const publicas = (await web.get('/api/publico/sedes')).datos;
    assert.ok(publicas.some(x => x.id === s.datos.id && x.latitud === -12.13));
    assert.ok(!publicas.some(x => x.id === oculta.datos.id));
    assert.equal((await admin.del(`/api/sedes/${s.datos.id}`)).status, 200);
    assert.ok(!(await web.get('/api/publico/sedes')).datos.some(x => x.id === s.datos.id));
  });

  it('sin el permiso "sedes" no se puede administrar', async () => {
    assert.equal((await recepcion.post('/api/sedes', { nombre: 'X', direccion: 'Y' })).status, 403);
  });
});

describe('Entrenadoras', () => {
  it('con sede y foto; la web no publica datos internos', async () => {
    const s = await admin.post('/api/sedes', { nombre: 'Sede Entrenadoras', direccion: 'Av. 3' });
    const foto = 'data:image/png;base64,' + Buffer.from('imagen').toString('base64');
    const e = await admin.post('/api/entrenadoras', { nombre: 'Lucía Fuerte', especialidad: 'Crossfit', descripcion: 'Coach', sede_id: s.datos.id, foto });
    assert.equal(e.status, 201, JSON.stringify(e.datos));
    const pub = (await web.get('/api/publico/entrenadoras')).datos.find(x => x.id === e.datos.id);
    assert.equal(pub.sede, 'Sede Entrenadoras');
    assert.equal(pub.foto, foto);
    assert.equal(pub.estado, undefined);
    // Al eliminar la sede, la entrenadora queda sin sede
    await admin.del(`/api/sedes/${s.datos.id}`);
    const despues = (await admin.get('/api/entrenadoras')).datos.find(x => x.id === e.datos.id);
    assert.equal(despues.sede_id, null);
  });

  it('valida nombre, foto y sede', async () => {
    assert.equal((await admin.post('/api/entrenadoras', { nombre: 'Ana 123', especialidad: 'Yoga' })).status, 400);
    assert.equal((await admin.post('/api/entrenadoras', { nombre: 'Ana Pérez', especialidad: 'Yoga', foto: 'javascript:alert(1)' })).status, 400);
    assert.equal((await admin.post('/api/entrenadoras', { nombre: 'Ana Pérez', especialidad: 'Yoga', sede_id: 999999 })).status, 400);
  });
});
