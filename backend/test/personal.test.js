// Mi perfil (foto del avatar) y asistencia del personal con la cámara (reconocido por su foto de perfil)
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const { iniciar } = require('./helpers/entorno');

let ctx, admin, recepcion, yo;
const miPerfil = () => require('../src/services/miPerfilService');
const { nombreModelo } = require('../src/services/facial');

// Patrón de rostro de prueba (el motor facial real se reemplaza: aquí no hay fotos de personas)
const patron = Array.from({ length: 512 }, (_, i) => Math.sin(i + 1));
const norma = Math.hypot(...patron);
const PATRON = patron.map(x => +(x / norma).toFixed(6));
let respuestaFacial = { ok: true, descriptor: PATRON, modelo: null };

async function fotoDataURL(color = '#e85a8c') {
  const png = await sharp({ create: { width: 600, height: 800, channels: 3, background: color } }).png().toBuffer();
  return 'data:image/png;base64,' + png.toString('base64');
}

before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  recepcion = await ctx.cliente().login('recepcion');
  yo = (await recepcion.get('/api/mi-perfil')).datos;
  respuestaFacial.modelo = nombreModelo();
  miPerfil().facial.analizar = async () => respuestaFacial;
  await ctx.pool.query('DELETE FROM asistencias_personal WHERE usuario_id = ?', [yo.id]);
  await ctx.pool.query('UPDATE usuarios SET foto = NULL, asistencia_facial = 0, asistencia_facial_en = NULL, descriptor_facial = NULL, modelo_facial = NULL WHERE id = ?', [yo.id]);
});
after(async () => {
  try {
    if (yo && yo.id) {
      await ctx.pool.query('DELETE FROM asistencias_personal WHERE usuario_id = ?', [yo.id]);
      await ctx.pool.query('UPDATE usuarios SET foto = NULL, asistencia_facial = 0, descriptor_facial = NULL, modelo_facial = NULL WHERE id = ?', [yo.id]);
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
    assert.equal(yo.asistencia_facial, false);
  });

  it('sube la foto (queda 400×400 en JPEG) y la sesión trae la URL del avatar', async () => {
    const r = await recepcion.put('/api/mi-perfil/foto', { imagen: await fotoDataURL() });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal(r.datos.tiene_foto, true);
    assert.equal(r.datos.vinculado, false, 'sin aceptar no se saca el patrón del rostro');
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
});

describe('Asistencia del personal con la cámara', () => {
  it('al aceptar, el patrón sale de la foto y la cámara lo reconoce; al retirar el permiso se borra', async () => {
    const r = await recepcion.put('/api/mi-perfil/asistencia-facial', { acepto: true });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal(r.datos.asistencia_facial, true);
    assert.equal(r.datos.vinculado, true);
    const galeria = require('../src/services/facial/galeria');
    const encontrado = await galeria.identificarPersonal(Float32Array.from(PATRON));
    assert.equal(encontrado.usuario_id, yo.id);
    assert.ok(encontrado.similitud > 0.99);
    const clienta = await galeria.identificar(Float32Array.from(PATRON));
    assert.ok(!clienta || clienta.similitud < 0.99, 'no se confunde con una clienta');

    const v = (await admin.get('/api/personal/asistencias/vinculados')).datos.find(u => u.id === yo.id);
    assert.equal(v.vinculado, true);

    const fuera = await recepcion.put('/api/mi-perfil/asistencia-facial', { acepto: false });
    assert.equal(fuera.datos.vinculado, false);
    const [[u]] = await ctx.pool.query('SELECT descriptor_facial FROM usuarios WHERE id = ?', [yo.id]);
    assert.equal(u.descriptor_facial, null);
    assert.equal(await galeria.identificarPersonal(Float32Array.from(PATRON)), null);
  });

  it('una foto donde no se reconoce el rostro avisa el motivo y no vincula', async () => {
    respuestaFacial = { ok: false, motivo: 'En la foto no se ve un rostro. Usa una foto de frente, con buena luz.' };
    const r = await recepcion.put('/api/mi-perfil/asistencia-facial', { acepto: true });
    assert.equal(r.datos.vinculado, false);
    assert.match(r.datos.aviso, /no se ve un rostro/);
    respuestaFacial = { ok: true, descriptor: PATRON, modelo: nombreModelo() };
    const otra = await recepcion.put('/api/mi-perfil/foto', { imagen: await fotoDataURL('#3366aa') });
    assert.equal(otra.datos.vinculado, true, 'con otra foto válida queda lista');
  });

  it('la cámara solo marca la entrada; pasar de nuevo no corta el turno; la salida la marca el trabajador', async (t) => {
    const personal = require('../src/services/asistenciaPersonalService');
    // Todo debe caer en el día de hoy: cerca de la medianoche se acorta el turno simulado (o se omite la prueba)
    const [[{ m }]] = await ctx.pool.query('SELECT TIMESTAMPDIFF(MINUTE, CURDATE(), NOW()) AS m');
    if (m < 70) return t.skip('muy cerca de la medianoche');
    const atras = Math.min(180, m - 2);
    assert.equal((await recepcion.get('/api/mi-perfil/turno')).datos.abierto, false);
    const e = await personal.marcar(yo.id);
    assert.equal(e.tipo, 'entrada');
    await ctx.pool.query('UPDATE asistencias_personal SET entrada = NOW() - INTERVAL ? MINUTE WHERE id = ?', [atras, e.id]);
    const otra = await personal.marcar(yo.id);
    assert.equal(otra.tipo, 'en_turno', 'pasar frente a la cámara horas después no marca salida');
    assert.match(otra.mensaje, /En turno desde las/);

    const turno = (await recepcion.get('/api/mi-perfil/turno')).datos;
    assert.equal(turno.abierto, true);
    assert.ok(turno.minutos_hoy >= atras - 1, String(turno.minutos_hoy));
    const enLista = (await admin.get('/api/personal/asistencias')).datos.filas.find(f => f.id === e.id);
    assert.equal(enLista.en_turno, true);

    const fin = await recepcion.post('/api/mi-perfil/turno/terminar');
    assert.equal(fin.status, 200, JSON.stringify(fin.datos));
    assert.ok(fin.datos.minutos >= atras - 1 && fin.datos.minutos <= atras + 1, String(fin.datos.minutos));
    assert.equal(fin.datos.abierto, false);
    assert.equal((await recepcion.post('/api/mi-perfil/turno/terminar')).status, 400, 'no hay turno abierto');
    assert.equal((await ctx.cliente().post('/api/mi-perfil/turno/terminar')).status, 401);

    const alSalir = await personal.marcar(yo.id);
    assert.equal(alSalir.tipo, 'turno_terminado', 'al irse pasa frente a la cámara: no abre otro turno');
    await ctx.pool.query('UPDATE asistencias_personal SET salida = NOW() - INTERVAL 61 MINUTE WHERE id = ?', [e.id]);
    assert.equal((await personal.marcar(yo.id)).tipo, 'entrada', 'vuelve más tarde: turno nuevo');

    const r = await admin.get('/api/personal/asistencias');
    const mio = r.datos.resumen.find(u => u.usuario_id === yo.id);
    assert.equal(mio.dias, 1);
    assert.equal(mio.en_turno, true);
    assert.equal(mio.sin_salida, 0, 'el turno abierto de hoy no cuenta como olvido');
    assert.equal(r.datos.filas.filter(f => f.usuario_id === yo.id).length, 2);
  });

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
    assert.equal(fila.metodo, 'Manual');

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

  it('si también es clienta (mismo DNI), la cámara la registra como personal; sin la opción activada, como clienta', async () => {
    const { identificarRostro } = require('../src/sockets/asistenciaFacial');
    const galeria = require('../src/services/facial/galeria');
    const otro = Array.from({ length: 512 }, (_, i) => Math.cos(i * 3 + 1));
    const n = Math.hypot(...otro);
    const ROSTRO = otro.map(x => +(x / n).toFixed(6));
    const c = await ctx.crearClienta();
    await ctx.pool.query('UPDATE clientes SET consentimiento_biometrico = 1 WHERE id = ?', [c.id]);
    await ctx.pool.query('INSERT INTO patrones_faciales (cliente_id, modelo, descriptor_json) VALUES (?, ?, ?)', [c.id, nombreModelo(), JSON.stringify(ROSTRO)]);
    try {
      await ctx.pool.query('UPDATE usuarios SET dni = ? WHERE id = ?', [c.dni, yo.id]);
      await recepcion.put('/api/mi-perfil/asistencia-facial', { acepto: true });
      galeria.invalidar();
      const r = await identificarRostro(Float32Array.from(ROSTRO));
      assert.equal(r.cliente_id, 'u' + yo.id, 'cuenta como personal');
      await recepcion.put('/api/mi-perfil/asistencia-facial', { acepto: false });
      galeria.invalidar();
      assert.equal((await identificarRostro(Float32Array.from(ROSTRO))).cliente_id, c.id, 'sin la opción, es la clienta');
    } finally {
      await ctx.pool.query('UPDATE usuarios SET dni = NULL WHERE id = ?', [yo.id]);
      await ctx.pool.query('DELETE FROM clientes WHERE id = ?', [c.id]);
      galeria.invalidar();
    }
  });

  it('quitar la foto borra también el patrón del rostro', async () => {
    const r = await recepcion.del('/api/mi-perfil/foto');
    assert.equal(r.datos.tiene_foto, false);
    assert.equal(r.datos.vinculado, false);
    assert.equal((await recepcion.get('/api/session')).datos.user.foto, null);
  });
});
