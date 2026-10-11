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

  it('Espacios: varias fotos, la web solo publica los activos y se valida cada foto', async () => {
    const foto = (t) => 'data:image/jpeg;base64,' + Buffer.from(t).toString('base64');
    const e = await admin.post('/api/espacios', { nombre: 'Zona Prueba', descripcion: 'Con fotos', icono: 'bi-heart-pulse', fotos: [foto('a'), foto('b')] });
    assert.equal(e.status, 201, JSON.stringify(e.datos));
    const oculto = await admin.post('/api/espacios', { nombre: 'Espacio Oculto', estado: 'Inactivo' });
    const pub = (await web.get('/api/publico/espacios')).datos;
    const mio = pub.find(x => x.id === e.datos.id);
    assert.deepEqual(mio.fotos, [foto('a'), foto('b')]);
    assert.equal(mio.estado, undefined, 'no publica datos internos');
    assert.ok(!pub.some(x => x.id === oculto.datos.id));
    // Editar sin enviar fotos las conserva; enviar [] las quita
    await admin.put(`/api/espacios/${e.datos.id}`, { nombre: 'Zona Prueba 2' });
    assert.equal((await admin.get('/api/espacios')).datos.find(x => x.id === e.datos.id).fotos.length, 2);
    await admin.put(`/api/espacios/${e.datos.id}`, { nombre: 'Zona Prueba 2', fotos: [] });
    assert.equal((await admin.get('/api/espacios')).datos.find(x => x.id === e.datos.id).fotos.length, 0);
    // Validaciones: foto que no es imagen, más de 6, ícono raro se reemplaza
    assert.equal((await admin.post('/api/espacios', { nombre: 'X', fotos: ['https://otro.com/a.jpg'] })).status, 400);
    assert.equal((await admin.post('/api/espacios', { nombre: 'X', fotos: Array(7).fill(foto('c')) })).status, 400);
    const raro = await admin.post('/api/espacios', { nombre: 'Ícono raro', icono: '"><script>' });
    assert.equal((await admin.get('/api/espacios')).datos.find(x => x.id === raro.datos.id).icono, 'bi-stars');
    assert.equal((await admin.del(`/api/espacios/${e.datos.id}`)).status, 200);
    assert.ok(!(await web.get('/api/publico/espacios')).datos.some(x => x.id === e.datos.id));
    assert.equal((await recepcion.post('/api/espacios', { nombre: 'Sin permiso' })).status, 403);
  });

  it('Video del inicio: subir, elegir, publicar en la configuración y eliminar (sin tocar los archivos reales)', async () => {
    const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypmp42'), Buffer.alloc(64)]);
    const sub = await admin.binario('/api/videos_inicio', mp4, 'video/mp4');
    assert.equal(sub.status, 200, JSON.stringify(sub.datos));
    assert.match(sub.datos.archivo, /^video_\d+\.mp4$/);
    // Un archivo que no es video se rechaza aunque diga ser video/mp4
    assert.equal((await admin.binario('/api/videos_inicio', Buffer.from('<script>alert(1)</script>'), 'video/mp4')).status, 400);
    // Elegirlo lo publica para la web y no borra los enlaces ya guardados
    await admin.post('/api/config_web', { whatsapp: 'https://wa.me/51987654321' });
    assert.equal((await admin.put('/api/videos_inicio/activos', { archivos: [sub.datos.archivo] })).status, 200);
    const cfg = (await web.get('/api/config_web')).datos;
    assert.deepEqual(cfg.videos_inicio, [sub.datos.archivo]);
    assert.equal(cfg.whatsapp, 'https://wa.me/51987654321');
    await admin.post('/api/config_web', { whatsapp: 'https://wa.me/51900000000' });
    assert.deepEqual((await web.get('/api/config_web')).datos.videos_inicio, [sub.datos.archivo], 'guardar los enlaces conserva los videos');
    // No se puede elegir un archivo inexistente ni salir de la carpeta
    assert.equal((await admin.put('/api/videos_inicio/activos', { archivos: ['../../app.js'] })).status, 400);
    // Eliminar lo quita también de la lista del inicio
    assert.equal((await admin.del(`/api/videos_inicio/${sub.datos.archivo}`)).status, 200);
    assert.deepEqual((await web.get('/api/config_web')).datos.videos_inicio, []);
    // Sin sesión no se puede subir (la página web pública solo lee la configuración)
    assert.equal((await web.binario('/api/videos_inicio', mp4, 'video/mp4')).status, 401);
  });

  it('valida nombre, foto y sede', async () => {
    assert.equal((await admin.post('/api/entrenadoras', { nombre: 'Ana 123', especialidad: 'Yoga' })).status, 400);
    assert.equal((await admin.post('/api/entrenadoras', { nombre: 'Ana Pérez', especialidad: 'Yoga', foto: 'javascript:alert(1)' })).status, 400);
    assert.equal((await admin.post('/api/entrenadoras', { nombre: 'Ana Pérez', especialidad: 'Yoga', sede_id: 999999 })).status, 400);
  });
});
