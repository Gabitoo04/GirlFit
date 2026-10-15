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

  it('entrada, segunda pasada sin efecto, salida después de 30 min y nueva entrada', async () => {
    const personal = require('../src/services/asistenciaPersonalService');
    const e = await personal.marcar(yo.id);
    assert.equal(e.tipo, 'entrada');
    assert.equal((await personal.marcar(yo.id)).tipo, 'ya_registrada');
    await ctx.pool.query('UPDATE asistencias_personal SET entrada = NOW() - INTERVAL 45 MINUTE WHERE id = ?', [e.id]);
    const s = await personal.marcar(yo.id);
    assert.equal(s.tipo, 'salida');
    assert.match(s.mensaje, /Salida registrada/);
    assert.equal((await personal.marcar(yo.id)).tipo, 'entrada', 'después de salir, vuelve a entrar');

    const r = await admin.get('/api/personal/asistencias');
    assert.equal(r.status, 200);
    const mio = r.datos.resumen.find(u => u.usuario_id === yo.id);
    assert.equal(mio.dias, 1);
    assert.ok(mio.minutos >= 44 && mio.minutos <= 46, String(mio.minutos));
    assert.equal(mio.sin_salida, 1);
    assert.equal(r.datos.filas.filter(f => f.usuario_id === yo.id).length, 2);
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
