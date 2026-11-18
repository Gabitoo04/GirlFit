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

// Fotos de prueba con la firma real del formato (el servidor revisa los primeros bytes, no solo "data:image/...")
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);

describe('Entrenadoras', () => {
  it('con sede y foto; la web no publica datos internos', async () => {
    const s = await admin.post('/api/sedes', { nombre: 'Sede Entrenadoras', direccion: 'Av. 3' });
    const foto = 'data:image/png;base64,' + Buffer.concat([PNG, Buffer.from('imagen')]).toString('base64');
    const disfrazada = 'data:image/png;base64,' + Buffer.from('esto es texto, no una imagen').toString('base64');
    assert.equal((await admin.post('/api/entrenadoras', { nombre: 'Foto Falsa', especialidad: 'Crossfit', foto: disfrazada })).status, 400, 'un texto con nombre de imagen no pasa');
    const e = await admin.post('/api/entrenadoras', { nombre: 'Lucía Fuerte', especialidad: 'Crossfit', descripcion: 'Coach', sede_id: s.datos.id, foto });
    assert.equal(e.status, 201, JSON.stringify(e.datos));
    const pub = (await web.get('/api/publico/entrenadoras')).datos.find(x => x.id === e.datos.id);
    assert.equal(pub.sede, 'Sede Entrenadoras');
    // La foto va por su propia dirección (caché de un año), no en base64 dentro del JSON
    assert.match(pub.foto, new RegExp(`^/api/publico/entrenadoras/${e.datos.id}/foto[?]v=[0-9a-f]{12}$`));
    const archivo = await fetch(ctx.base + pub.foto);
    assert.deepEqual([archivo.status, archivo.headers.get('content-type')], [200, 'image/png']);
    assert.deepEqual(Buffer.from(await archivo.arrayBuffer()), Buffer.concat([PNG, Buffer.from('imagen')]));
    assert.equal(pub.estado, undefined);
    // Al eliminar la sede, la entrenadora queda sin sede
    await admin.del(`/api/sedes/${s.datos.id}`);
    const despues = (await admin.get('/api/entrenadoras')).datos.find(x => x.id === e.datos.id);
    assert.equal(despues.sede_id, null);
  });

  it('Espacios: varias fotos, la web solo publica los activos y se valida cada foto', async () => {
    const foto = (t) => 'data:image/jpeg;base64,' + Buffer.concat([JPG, Buffer.from(t)]).toString('base64');
    const e = await admin.post('/api/espacios', { nombre: 'Zona Prueba', descripcion: 'Con fotos', icono: 'bi-heart-pulse', fotos: [foto('a'), foto('b')] });
    assert.equal(e.status, 201, JSON.stringify(e.datos));
    const oculto = await admin.post('/api/espacios', { nombre: 'Espacio Oculto', estado: 'Inactivo' });
    const pub = (await web.get('/api/publico/espacios')).datos;
    const mio = pub.find(x => x.id === e.datos.id);
    assert.equal(mio.fotos.length, 2);
    for (const [i, t] of [[0, 'a'], [1, 'b']]) {
      assert.match(mio.fotos[i], new RegExp(`^/api/publico/espacios/${e.datos.id}/foto/${i}[?]v=[0-9a-f]{12}$`));
      const r = await fetch(ctx.base + mio.fotos[i]);
      assert.equal(r.headers.get('content-type'), 'image/jpeg');
      assert.deepEqual(Buffer.from(await r.arrayBuffer()), Buffer.concat([JPG, Buffer.from(t)]));
    }
    assert.equal((await fetch(ctx.base + `/api/publico/espacios/${oculto.datos.id}/foto/0`)).status, 404, 'de un espacio oculto no se sirve nada');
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

  it('Carrusel del inicio: fechas desde/hasta, validaciones y ofertas automáticas', async () => {
    const dia = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
    const vigente = await admin.post('/api/carrusel', { titulo: 'Promo vigente', texto: 'Solo esta semana', boton_texto: 'Inscríbete', boton_destino: 'membresias', desde: dia(-1), hasta: dia(3) });
    assert.equal(vigente.status, 201, JSON.stringify(vigente.datos));
    const futura = await admin.post('/api/carrusel', { titulo: 'Promo futura', desde: dia(5) });
    const vencida = await admin.post('/api/carrusel', { titulo: 'Promo vencida', hasta: dia(-2) });
    const pausada = await admin.post('/api/carrusel', { titulo: 'Promo pausada', estado: 'Inactivo' });
    assert.ok([futura, vencida, pausada].every(r => r.status === 201));
    let pub = (await web.get('/api/publico/carrusel')).datos;
    const titulos = pub.map(d => d.titulo);
    assert.ok(titulos.includes('Promo vigente'));
    assert.ok(!titulos.some(t => ['Promo futura', 'Promo vencida', 'Promo pausada'].includes(t)), 'solo se publica lo vigente');
    assert.equal(pub.find(d => d.titulo === 'Promo vigente').boton_destino, 'membresias');
    // Validaciones
    assert.equal((await admin.post('/api/carrusel', { titulo: '' })).status, 400);
    assert.equal((await admin.post('/api/carrusel', { titulo: 'X', desde: dia(3), hasta: dia(1) })).status, 400, 'hasta antes de desde');
    assert.equal((await admin.post('/api/carrusel', { titulo: 'X', boton_texto: 'Ir' })).status, 400, 'botón sin destino');
    assert.equal((await admin.post('/api/carrusel', { titulo: 'X', foto: 'https://otro.com/a.jpg' })).status, 400);
    // Encuadre de la foto: "X% Y%" entre 0 y 100; cualquier otra cosa queda centrada (se usa como CSS en la web)
    const enc = await admin.post('/api/carrusel', { titulo: 'Encuadre', encuadre: '50% 20%' });
    const malo = await admin.post('/api/carrusel', { titulo: 'Encuadre malo', encuadre: '50% 20%; background:url(x)' });
    const lista = (await admin.get('/api/carrusel')).datos.diapositivas;
    assert.equal(lista.find(d => d.id === enc.datos.id).encuadre, '50% 20%');
    assert.equal(lista.find(d => d.id === malo.datos.id).encuadre, '50% 50%');
    // Banner: imagen sin título (ya trae su texto) y mostrada completa; sin título ni imagen no se acepta
    const img = 'data:image/jpeg;base64,' + Buffer.concat([JPG, Buffer.from('banner')]).toString('base64');
    assert.equal((await admin.post('/api/carrusel', { titulo: '', texto: 'solo texto' })).status, 400, 'sin título ni imagen');
    const banner = await admin.post('/api/carrusel', { titulo: '', foto: img, ajuste: 'Completa' });
    assert.equal(banner.status, 201, JSON.stringify(banner.datos));
    assert.equal((await admin.put(`/api/carrusel/${banner.datos.id}`, { titulo: '', ajuste: 'Completa' })).status, 200, 'editar sin reenviar la imagen');
    // La foto llega por su propia dirección (con caché larga), no en base64 dentro del JSON
    const pubBanner = (await web.get('/api/publico/carrusel')).datos.find(d => d.foto && d.foto.startsWith(`/api/publico/carrusel/${banner.datos.id}/foto?v=`));
    assert.ok(pubBanner, 'el banner llega con la dirección de su foto');
    const archivo = await fetch(ctx.base + pubBanner.foto);
    assert.equal(archivo.headers.get('content-type'), 'image/jpeg');
    assert.deepEqual(Buffer.from(await archivo.arrayBuffer()), Buffer.concat([JPG, Buffer.from('banner')]));
    assert.equal(pubBanner.ajuste, 'Completa');
    assert.equal(pubBanner.titulo, null);
    await admin.del(`/api/carrusel/${banner.datos.id}`);
    // Ofertas automáticas: un plan con oferta vigente aparece solo; al desactivar el interruptor, no
    const [[plan]] = await ctx.pool.query("SELECT id, nombre, precio FROM membresias WHERE estado = 'Activo' ORDER BY precio DESC LIMIT 1");
    await ctx.pool.query('UPDATE membresias SET precio_oferta = ?, oferta_hasta = ? WHERE id = ?', [Number(plan.precio) - 10, dia(7), plan.id]);
    try {
      assert.equal((await admin.put('/api/carrusel/ofertas', { activo: true })).status, 200);
      pub = (await web.get('/api/publico/carrusel')).datos;
      const oferta = pub.find(d => d.tipo === 'oferta' && d.titulo.startsWith(plan.nombre));
      assert.ok(oferta, 'la oferta vigente se agrega sola');
      assert.equal(oferta.boton_destino, 'membresias');
      await admin.put('/api/carrusel/ofertas', { activo: false });
      assert.ok(!(await web.get('/api/publico/carrusel')).datos.some(d => d.tipo === 'oferta'));
    } finally {
      await ctx.pool.query('UPDATE membresias SET precio_oferta = NULL, oferta_hasta = NULL WHERE id = ?', [plan.id]);
      await admin.put('/api/carrusel/ofertas', { activo: true });
    }
    assert.equal((await admin.del(`/api/carrusel/${vigente.datos.id}`)).status, 200);
    assert.ok(!(await web.get('/api/publico/carrusel')).datos.some(d => d.titulo === 'Promo vigente'));
    assert.equal((await recepcion.post('/api/carrusel', { titulo: 'Sin permiso' })).status, 403);
  });

  it('valida nombre, foto y sede', async () => {
    assert.equal((await admin.post('/api/entrenadoras', { nombre: 'Ana 123', especialidad: 'Yoga' })).status, 400);
    assert.equal((await admin.post('/api/entrenadoras', { nombre: 'Ana Pérez', especialidad: 'Yoga', foto: 'javascript:alert(1)' })).status, 400);
    assert.equal((await admin.post('/api/entrenadoras', { nombre: 'Ana Pérez', especialidad: 'Yoga', sede_id: 999999 })).status, 400);
    assert.equal((await admin.post('/api/entrenadoras', { nombre: 'Ana Pérez', especialidad: 'Yoga', genero: 'Otro' })).status, 400);
  });

  it('entrenadores hombres: el género se guarda y la web lo recibe (por defecto, Femenino)', async () => {
    const h = await admin.post('/api/entrenadoras', { nombre: 'Carlos Ruiz', genero: 'Masculino', especialidad: 'Funcional' });
    assert.ok(h.status < 300, JSON.stringify(h.datos));
    const m = await admin.post('/api/entrenadoras', { nombre: 'Rosa Vega', especialidad: 'Baile' });
    const web = (await ctx.cliente().get('/api/publico/entrenadoras')).datos;
    assert.equal(web.find(x => x.id === h.datos.id).genero, 'Masculino');
    assert.equal(web.find(x => x.id === m.datos.id).genero, 'Femenino');
  });
});
