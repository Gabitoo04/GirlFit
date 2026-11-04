// Mi perfil (foto, contacto, contraseña, horas), turno manual del personal y asistencia en Usuarios
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const { iniciar } = require('./helpers/entorno');
const { CREDENCIALES } = require('./preparar-bd-prueba');

let ctx, admin, recepcion, yo, original;

async function fotoDataURL(color = '#e85a8c') {
  const png = await sharp({ create: { width: 600, height: 800, channels: 3, background: color } }).png().toBuffer();
  return 'data:image/png;base64,' + png.toString('base64');
}

before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  recepcion = await ctx.cliente().login('recepcion');
  yo = (await recepcion.get('/api/mi-perfil')).datos;
  const [[u]] = await ctx.pool.query('SELECT correo, celular, password_hash FROM usuarios WHERE id = ?', [yo.id]);
  original = u; // se restaura al final para no romper otras pruebas
  await ctx.pool.query('DELETE FROM asistencias_personal WHERE usuario_id = ?', [yo.id]);
  await ctx.pool.query('UPDATE usuarios SET foto = NULL WHERE id = ?', [yo.id]);
});
after(async () => {
  try {
    if (yo && yo.id) {
      await ctx.pool.query('DELETE FROM asistencias_personal WHERE usuario_id = ?', [yo.id]);
      await ctx.pool.query('UPDATE usuarios SET foto = NULL, correo = ?, celular = ?, password_hash = ? WHERE id = ?', [original.correo, original.celular, original.password_hash, yo.id]);
    }
  } finally {
    await ctx.cerrar(); // siempre: si no, el proceso de pruebas queda colgado
  }
});

describe('Mi perfil: foto del avatar', () => {
  it('solo con sesión; cada trabajador ve sus datos', async () => {
    assert.equal((await ctx.cliente().get('/api/mi-perfil')).status, 401);
    assert.equal((await ctx.cliente().put('/api/mi-perfil/foto', { imagen: 'x' })).status, 401);
    assert.equal(yo.perfil, 'Recepcionista');
    assert.equal(yo.tiene_foto, false);
    assert.ok(!('asistencia_facial' in yo) && !('vinculado' in yo), 'ya no hay nada facial en Mi perfil');
  });

  it('sube la foto (queda 400×400 en JPEG) y la sesión trae la URL del avatar', async () => {
    const r = await recepcion.put('/api/mi-perfil/foto', { imagen: await fotoDataURL() });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal(r.datos.tiene_foto, true);
    const s = (await recepcion.get('/api/session')).datos;
    assert.match(s.user.foto, new RegExp(`^/api/mi-perfil/foto/${yo.id}\\?v=\\d+$`));
    const img = await recepcion.crudo(s.user.foto);
    assert.equal(img.headers.get('content-type'), 'image/jpeg');
    const meta = await sharp(Buffer.from(await img.arrayBuffer())).metadata();
    assert.deepEqual([meta.width, meta.height], [400, 400]);
    assert.equal((await ctx.cliente().crudo(s.user.foto)).status, 401, 'la foto no es pública');
  });

  it('rechaza archivos que no son imágenes', async () => {
    assert.equal((await recepcion.put('/api/mi-perfil/foto', { imagen: 'data:text/html;base64,PGI+' })).status, 400);
    assert.equal((await recepcion.put('/api/mi-perfil/foto', { imagen: 'data:image/png;base64,AAAA' })).status, 400);
  });

  it('quitar la foto la borra y el avatar queda sin foto', async () => {
    const r = await recepcion.del('/api/mi-perfil/foto');
    assert.equal(r.datos.tiene_foto, false);
    assert.equal((await recepcion.get('/api/session')).datos.user.foto, null);
  });
});

describe('Mi perfil: datos de contacto', () => {
  it('solo con sesión y valida correo y celular con los mismos mensajes', async () => {
    assert.equal((await ctx.cliente().put('/api/mi-perfil/contacto', { correo: 'a@b.com', celular: '' })).status, 401);
    const malCorreo = await recepcion.put('/api/mi-perfil/contacto', { correo: 'no-es-correo', celular: '' });
    assert.equal(malCorreo.status, 400);
    assert.match(malCorreo.datos.error, /El correo no es válido/);
    const sinCorreo = await recepcion.put('/api/mi-perfil/contacto', { correo: '', celular: '' });
    assert.equal(sinCorreo.status, 400);
    assert.match(sinCorreo.datos.error, /El correo es obligatorio/);
    const malCel = await recepcion.put('/api/mi-perfil/contacto', { correo: original.correo, celular: '12345' });
    assert.equal(malCel.status, 400);
    assert.match(malCel.datos.error, /El celular debe tener 9 dígitos y empezar con 9/);
  });

  it('rechaza el correo de otro usuario', async () => {
    const r = await recepcion.put('/api/mi-perfil/contacto', { correo: CREDENCIALES.admin.correo, celular: '' });
    assert.equal(r.status, 400);
    assert.match(r.datos.error, /ya pertenece a otro usuario/);
  });

  it('guarda correo y celular (normalizados) y queda en la bitácora', async () => {
    const r = await recepcion.put('/api/mi-perfil/contacto', { correo: 'Recepcion.Nueva@GirlFit.test', celular: '+51 987-654-321' });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal(r.datos.correo, 'recepcion.nueva@girlfit.test');
    assert.equal(r.datos.celular, '987654321');
    assert.equal((await recepcion.get('/api/mi-perfil')).datos.celular, '987654321');
    const [[bit]] = await ctx.pool.query("SELECT descripcion FROM bitacora WHERE usuario_id = ? AND descripcion = 'Cambió sus datos de contacto' ORDER BY id DESC LIMIT 1", [yo.id]);
    assert.ok(bit, 'queda en la bitácora');
    const v = await recepcion.put('/api/mi-perfil/contacto', { correo: original.correo, celular: '' });
    assert.equal(v.status, 200, JSON.stringify(v.datos));
    assert.equal(v.datos.celular, null);
  });
});

describe('Mi perfil: cambiar la contraseña', () => {
  const NUEVA = 'Nueva98765';
  it('solo con sesión; la actual incorrecta, la débil y la igual a la actual dan 400', async () => {
    assert.equal((await ctx.cliente().put('/api/mi-perfil/clave', { actual: 'x', nueva: NUEVA })).status, 401);
    const mala = await recepcion.put('/api/mi-perfil/clave', { actual: 'Incorrecta1', nueva: NUEVA });
    assert.equal(mala.status, 400);
    assert.match(mala.datos.error, /contraseña actual no es correcta/);
    assert.equal((await recepcion.put('/api/mi-perfil/clave', { nueva: NUEVA })).status, 400, 'sin la actual');
    const debil = await recepcion.put('/api/mi-perfil/clave', { actual: CREDENCIALES.recepcion.password, nueva: 'corta1' });
    assert.equal(debil.status, 400);
    assert.match(debil.datos.error, /al menos 8 caracteres, con letras y números/);
    assert.equal((await recepcion.put('/api/mi-perfil/clave', { actual: CREDENCIALES.recepcion.password, nueva: 'sololetrasaaa' })).status, 400);
    const igual = await recepcion.put('/api/mi-perfil/clave', { actual: CREDENCIALES.recepcion.password, nueva: CREDENCIALES.recepcion.password });
    assert.equal(igual.status, 400);
    assert.match(igual.datos.error, /distinta de la actual/);
  });

  it('con la actual correcta cambia: entra con la nueva y ya no con la vieja (y queda en la bitácora)', async () => {
    const { correo, password } = CREDENCIALES.recepcion;
    try {
      const r = await recepcion.put('/api/mi-perfil/clave', { actual: password, nueva: NUEVA });
      assert.equal(r.status, 200, JSON.stringify(r.datos));
      assert.notEqual((await ctx.cliente().post('/api/login', { correo, password })).status, 200, 'la vieja ya no sirve');
      assert.equal((await ctx.cliente().post('/api/login', { correo, password: NUEVA })).status, 200, 'la nueva sí');
      const [[bit]] = await ctx.pool.query("SELECT descripcion FROM bitacora WHERE usuario_id = ? AND descripcion = 'Cambió su contraseña' ORDER BY id DESC LIMIT 1", [yo.id]);
      assert.ok(bit, 'queda en la bitácora');
    } finally {
      await ctx.pool.query('UPDATE usuarios SET password_hash = ? WHERE id = ?', [original.password_hash, yo.id]);
    }
    assert.equal((await ctx.cliente().post('/api/login', { correo, password })).status, 200, 'contraseña original restaurada');
    // Restaurar la clave desde la BD cuenta como "otra persona la cambió": esa sesión se cerró (sesionVigente.js)
    assert.equal((await recepcion.get('/api/mi-perfil')).status, 401);
    recepcion = await ctx.cliente().login('recepcion');
  });
});

describe('Mi perfil: mis horas', () => {
  it('suma lo trabajado hoy, en la semana y en el mes (en minutos)', async (t) => {
    assert.equal((await ctx.cliente().get('/api/mi-perfil/horas')).status, 401);
    const vacio = (await recepcion.get('/api/mi-perfil/horas')).datos;
    assert.deepEqual([vacio.hoy, vacio.semana, vacio.mes, vacio.dias_mes, vacio.turnos.length], [0, 0, 0, 0, 0]);
    // Los turnos de hoy deben caer hoy: cerca de la medianoche se omite
    const [[{ m, dia }]] = await ctx.pool.query('SELECT TIMESTAMPDIFF(MINUTE, CURDATE(), NOW()) AS m, DAY(CURDATE()) AS dia');
    if (m < 200) return t.skip('muy cerca de la medianoche');
    await ctx.pool.query(
      `INSERT INTO asistencias_personal (usuario_id, entrada, salida, metodo) VALUES
       (?, NOW() - INTERVAL 180 MINUTE, NOW() - INTERVAL 120 MINUTE, 'Manual'),
       (?, NOW() - INTERVAL 90 MINUTE, NOW() - INTERVAL 60 MINUTE, 'Manual')`, [yo.id, yo.id]);
    try {
      let h = (await recepcion.get('/api/mi-perfil/horas')).datos;
      assert.deepEqual([h.hoy, h.semana, h.mes, h.dias_mes, h.turnos.length], [90, 90, 90, 1, 2]);
      assert.deepEqual(h.turnos.map(x => x.minutos).sort((a, b) => a - b), [30, 60]);
      assert.equal(h.turnos.some(x => x.abierto), false);

      // Un turno de hace 3 días entra en la semana y, si es del mismo mes, también en el mes
      await ctx.pool.query(
        "INSERT INTO asistencias_personal (usuario_id, entrada, salida, metodo) VALUES (?, CURDATE() - INTERVAL 3 DAY + INTERVAL 8 HOUR, CURDATE() - INTERVAL 3 DAY + INTERVAL 10 HOUR, 'Manual')", [yo.id]);
      h = (await recepcion.get('/api/mi-perfil/horas')).datos;
      assert.equal(h.hoy, 90);
      assert.equal(h.semana, 210);
      assert.equal(h.mes, dia > 3 ? 210 : 90);
      assert.equal(h.dias_mes, dia > 3 ? 2 : 1);
    } finally {
      await ctx.pool.query('DELETE FROM asistencias_personal WHERE usuario_id = ?', [yo.id]);
    }
  });
});

describe('Turno del personal: siempre a mano', () => {
  it('cualquier perfil (la recepcionista) inicia y termina su turno; no puede abrir dos', async (t) => {
    const [[{ m }]] = await ctx.pool.query('SELECT TIMESTAMPDIFF(MINUTE, CURDATE(), NOW()) AS m');
    if (m < 70) return t.skip('muy cerca de la medianoche');
    const atras = Math.min(180, m - 2);
    const antes = (await recepcion.get('/api/mi-perfil/turno')).datos;
    assert.equal(antes.manual, true, 'todos marcan a mano');
    assert.equal(antes.abierto, false);
    assert.equal((await ctx.cliente().post('/api/mi-perfil/turno/iniciar')).status, 401);

    const r = await recepcion.post('/api/mi-perfil/turno/iniciar');
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal(r.datos.tipo, 'entrada');
    assert.equal(r.datos.abierto, true);
    const otra = await recepcion.post('/api/mi-perfil/turno/iniciar');
    assert.equal(otra.status, 400);
    assert.match(otra.datos.error, /Ya estás en turno/);
    const [[a]] = await ctx.pool.query('SELECT metodo FROM asistencias_personal WHERE id = ?', [r.datos.id]);
    assert.equal(a.metodo, 'Manual');

    await ctx.pool.query('UPDATE asistencias_personal SET entrada = NOW() - INTERVAL ? MINUTE WHERE id = ?', [atras, r.datos.id]);
    const turno = (await recepcion.get('/api/mi-perfil/turno')).datos;
    assert.equal(turno.abierto, true);
    assert.ok(turno.minutos_hoy >= atras - 1, String(turno.minutos_hoy));
    const enLista = (await admin.get('/api/personal/asistencias')).datos.filas.find(f => f.id === r.datos.id);
    assert.equal(enLista.en_turno, true);

    const fin = await recepcion.post('/api/mi-perfil/turno/terminar');
    assert.equal(fin.status, 200, JSON.stringify(fin.datos));
    assert.ok(fin.datos.minutos >= atras - 1 && fin.datos.minutos <= atras + 1, String(fin.datos.minutos));
    assert.equal(fin.datos.abierto, false);
    assert.equal((await recepcion.post('/api/mi-perfil/turno/terminar')).status, 400, 'no hay turno abierto');
    assert.equal((await ctx.cliente().post('/api/mi-perfil/turno/terminar')).status, 401);

    assert.equal((await recepcion.post('/api/mi-perfil/turno/iniciar')).status, 400, 'recién terminó: no abre otro turno enseguida');
    await ctx.pool.query('UPDATE asistencias_personal SET salida = NOW() - INTERVAL 61 MINUTE WHERE id = ?', [r.datos.id]);
    assert.equal((await recepcion.post('/api/mi-perfil/turno/iniciar')).status, 200, 'pasada una hora, turno nuevo');

    const rep = await admin.get('/api/personal/asistencias');
    const mio = rep.datos.resumen.find(u => u.usuario_id === yo.id);
    assert.equal(mio.dias, 1);
    assert.equal(mio.en_turno, true);
    assert.equal(mio.sin_salida, 0, 'el turno abierto de hoy no cuenta como olvido');
    assert.equal(rep.datos.filas.filter(f => f.usuario_id === yo.id).length, 2);
  });

  it('en-turno: lista al personal activo y marca quién tiene el turno abierto; solo con permiso de Usuarios', async (t) => {
    assert.equal((await ctx.cliente().get('/api/personal/asistencias/en-turno')).status, 401);
    assert.equal((await recepcion.get('/api/personal/asistencias/en-turno')).status, 403);
    const lista = (await admin.get('/api/personal/asistencias/en-turno')).datos;
    assert.ok(Array.isArray(lista) && lista.length >= 2);
    const fila = lista.find(u => u.id === yo.id);
    assert.ok(fila && fila.perfil === 'Recepcionista' && 'tiene_foto' in fila);
    assert.ok(!('vinculado' in fila) && !('asistencia_facial' in fila));
    const [[{ m }]] = await ctx.pool.query('SELECT TIMESTAMPDIFF(MINUTE, CURDATE(), NOW()) AS m');
    if (m < 70) return t.skip('muy cerca de la medianoche');
    await ctx.pool.query('DELETE FROM asistencias_personal WHERE usuario_id = ?', [yo.id]);
    assert.equal((await admin.get('/api/personal/asistencias/en-turno')).datos.find(u => u.id === yo.id).en_turno, false);
    assert.equal((await recepcion.post('/api/mi-perfil/turno/iniciar')).status, 200);
    const con = (await admin.get('/api/personal/asistencias/en-turno')).datos.find(u => u.id === yo.id);
    assert.equal(con.en_turno, true);
    assert.match(con.desde, /^\d\d:\d\d$/);
    assert.equal((await recepcion.post('/api/mi-perfil/turno/terminar')).status, 200);
    const sin = (await admin.get('/api/personal/asistencias/en-turno')).datos.find(u => u.id === yo.id);
    assert.equal(sin.en_turno, false);
    assert.equal(sin.desde, null);
  });
});

describe('Asistencia del personal: administración', () => {
  it('el administrador agrega, corrige y elimina registros (validados y en la bitácora)', async () => {
    const ayer = new Date(Date.now() - 86400000);
    const fecha = new Date(ayer.getTime() - ayer.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const nuevo = await admin.post('/api/personal/asistencias', { usuario_id: yo.id, fecha, entrada: '08:00', salida: null });
    assert.equal(nuevo.status, 200, JSON.stringify(nuevo.datos));
    const sinSalida = (await admin.get(`/api/personal/asistencias?desde=${fecha}&hasta=${fecha}`)).datos;
    assert.equal(sinSalida.resumen.find(u => u.usuario_id === yo.id).sin_salida, 1, 'de un día anterior sin salida: olvido');

    const ok = await admin.put(`/api/personal/asistencias/${nuevo.datos.id}`, { entrada: '08:00', salida: '14:30' });
    assert.equal(ok.status, 200, JSON.stringify(ok.datos));
    const dia = (await admin.get(`/api/personal/asistencias?desde=${fecha}&hasta=${fecha}`)).datos;
    const fila = dia.filas.find(f => f.id === nuevo.datos.id);
    assert.equal(fila.minutos, 390);
    assert.equal(fila.metodo, 'Agregado', 'lo agregó el administrador');

    assert.equal((await admin.put(`/api/personal/asistencias/${nuevo.datos.id}`, { entrada: '15:00', salida: '14:00' })).status, 400, 'salida antes de la entrada');
    assert.equal((await admin.put(`/api/personal/asistencias/${nuevo.datos.id}`, { entrada: '25:00' })).status, 400, 'hora inválida');
    assert.equal((await admin.post('/api/personal/asistencias', { usuario_id: yo.id, fecha: '2099-01-01', entrada: '08:00' })).status, 400, 'día futuro');
    assert.equal((await recepcion.put(`/api/personal/asistencias/${nuevo.datos.id}`, { entrada: '07:00', salida: '14:30' })).status, 403, 'solo quien gestiona Usuarios');

    const [[bit]] = await ctx.pool.query("SELECT descripcion FROM bitacora WHERE entidad = 'asistencias_personal' AND entidad_id = ? ORDER BY id DESC LIMIT 1", [nuevo.datos.id]);
    assert.match(bit.descripcion, /Corrigió la asistencia .* 08:00 - 14:30/);

    assert.equal((await admin.del(`/api/personal/asistencias/${nuevo.datos.id}`)).status, 200);
    assert.equal((await admin.del(`/api/personal/asistencias/${nuevo.datos.id}`)).status, 404);
    const [[borrada]] = await ctx.pool.query('SELECT eliminado_en, eliminado_por FROM asistencias_personal WHERE id = ?', [nuevo.datos.id]);
    assert.ok(borrada && borrada.eliminado_en, 'borrado lógico: la fila sigue en la base');
    assert.ok(borrada.eliminado_por, 'con quién la eliminó');
    const despues = (await admin.get(`/api/personal/asistencias?desde=${fecha}&hasta=${fecha}`)).datos;
    assert.ok(!despues.filas.some(f => f.id === nuevo.datos.id), 'no aparece ni suma horas');
  });

  it('el reporte es solo para quien gestiona Usuarios y valida las fechas', async () => {
    assert.equal((await recepcion.get('/api/personal/asistencias')).status, 403);
    assert.equal((await ctx.cliente().get('/api/personal/asistencias')).status, 401);
    assert.equal((await admin.get('/api/personal/asistencias?desde=2026-10-10&hasta=2026-10-01')).status, 400);
  });
});
