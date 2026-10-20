// Alerta de permanencia (una asistencia por visita) y entrenadoras sin cámara (marcan su turno a mano)
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const { iniciar } = require('./helpers/entorno');

let ctx, recepcion, yo;
const email = () => require('../src/services/emailService');
const asistencia = () => require('../src/services/asistenciaService');
const { LIMITE_MINUTOS } = require('../src/services/permanenciaService');
const clientas = [];

const correosA = (destino) => (email().enviados || []).filter(c => c.to === destino && /descanso/i.test(c.subject));

// Clienta con membresía y correo, que entró hace "minutos" y sigue dentro
async function clientaDentro(minutos, { salida = false } = {}) {
  const c = await ctx.crearClienta({ conMembresia: true });
  clientas.push(c.id);
  c.correo = `perm${c.dni}@girlfit.test`;
  await ctx.pool.query('UPDATE clientes SET correo = ?, nombres = ?, apellidos = ? WHERE id = ?', [c.correo, 'Lucía', 'Pérez Soto', c.id]);
  const [r] = await ctx.pool.query(
    "INSERT INTO asistencias (cliente_id, fecha_hora, salida_en, estado, observaciones) VALUES (?, NOW() - INTERVAL ? MINUTE, ?, 'Ingreso Exitoso', 'Ingreso correcto mediante: Facial')",
    [c.id, minutos, salida ? new Date() : null]);
  c.asistencia = r.insertId;
  return c;
}
const alertaDe = async (id) => (await ctx.pool.query('SELECT alerta_permanencia_en FROM asistencias WHERE id = ?', [id]))[0][0].alerta_permanencia_en;

before(async () => {
  ctx = await iniciar();
  recepcion = await ctx.cliente().login('recepcion');
  yo = (await recepcion.get('/api/mi-perfil')).datos;
});
after(async () => {
  try {
    if (clientas.length) {
      await ctx.pool.query("DELETE FROM notificaciones WHERE clave LIKE 'permanencia:%'");
      await ctx.pool.query('DELETE FROM asistencias WHERE cliente_id IN (?)', [clientas]);
      await ctx.pool.query('DELETE FROM clientes_membresias WHERE cliente_id IN (?)', [clientas]);
      await ctx.pool.query('DELETE FROM clientes WHERE id IN (?)', [clientas]);
    }
    if (yo && yo.id) {
      await ctx.pool.query("UPDATE usuarios SET perfil = 'Recepcionista', asistencia_facial = 0, descriptor_facial = NULL, modelo_facial = NULL WHERE id = ?", [yo.id]);
      await ctx.pool.query('DELETE FROM asistencias_personal WHERE usuario_id = ?', [yo.id]);
    }
  } finally {
    await ctx.cerrar();
  }
});

describe('Alerta de permanencia', () => {
  it('el límite es 2 h 30 min (90 min de clase + 1 hora de margen)', () => {
    assert.equal(LIMITE_MINUTOS, 150);
  });

  it('pasado el límite, la cámara no crea otra asistencia: envía UN correo con la foto y avisa en la campana', async () => {
    const c = await clientaDentro(LIMITE_MINUTOS + 5);
    const jpeg = await sharp({ create: { width: 640, height: 480, channels: 3, background: '#d6578f' } }).jpeg().toBuffer();
    const r = await asistencia().registrarIngreso(c.id, 'Facial', { foto: { jpeg, caja: [200, 120, 360, 300] } });
    assert.equal(r.estado, 'Duplicado');
    const [[{ n }]] = await ctx.pool.query('SELECT COUNT(*) AS n FROM asistencias WHERE cliente_id = ?', [c.id]);
    assert.equal(n, 1, 'sigue habiendo una sola asistencia');

    const correos = correosA(c.correo);
    assert.equal(correos.length, 1);
    assert.match(correos[0].html, /Tienes más de 2 horas y media entrenando/);
    assert.match(correos[0].html, /vuelve mañana/);
    assert.equal(correos[0].attachments.filter(a => a.cid === 'foto-permanencia').length, 1, 'lleva la foto de la cámara');
    assert.ok(await alertaDe(c.asistencia), 'queda marcada en la asistencia');

    const [[aviso]] = await ctx.pool.query('SELECT titulo, detalle, opcion FROM notificaciones WHERE clave = ?', [`permanencia:${c.asistencia}`]);
    assert.match(aviso.titulo, /Lucía Pérez lleva más de 2 horas y media entrenando/);
    assert.match(aviso.detalle, /se le envió un correo/);
    assert.equal(aviso.opcion, 'asistencias');

    // Vuelve a pasar frente a la cámara: no se le satura con más correos
    await asistencia().registrarIngreso(c.id, 'Facial', { foto: { jpeg, caja: [200, 120, 360, 300] } });
    assert.equal(correosA(c.correo).length, 1);
  });

  it('antes del límite, solo se ignora (ni correo ni aviso)', async () => {
    const c = await clientaDentro(40);
    assert.equal((await asistencia().registrarIngreso(c.id, 'Facial')).estado, 'Duplicado');
    assert.equal(correosA(c.correo).length, 0);
    assert.equal(await alertaDe(c.asistencia), null);
  });

  it('solo la cámara dispara la alerta (no el registro manual ni la huella)', async () => {
    const c = await clientaDentro(LIMITE_MINUTOS + 10);
    await asistencia().registrarIngreso(c.id, 'Manual');
    await asistencia().registrarIngreso(c.id, 'Biométrico');
    assert.equal(correosA(c.correo).length, 0);
  });

  it('si recepción ya marcó su salida, no hay alerta: se mantiene el reingreso', async () => {
    const c = await clientaDentro(LIMITE_MINUTOS + 10, { salida: true });
    const r = await asistencia().registrarIngreso(c.id, 'Facial');
    assert.equal(r.estado, 'Aprobado');
    assert.match(r.notas, /Reingreso/);
    assert.equal(correosA(c.correo).length, 0);
  });

  it('sin correo propio, se marca igual y recepción ve que debe avisarle', async () => {
    const c = await clientaDentro(LIMITE_MINUTOS + 1);
    await ctx.pool.query('UPDATE clientes SET correo = NULL WHERE id = ?', [c.id]);
    await asistencia().registrarIngreso(c.id, 'Facial');
    assert.ok(await alertaDe(c.asistencia));
    const [[aviso]] = await ctx.pool.query('SELECT detalle FROM notificaciones WHERE clave = ?', [`permanencia:${c.asistencia}`]);
    assert.match(aviso.detalle, /no tiene correo/);
  });
});

describe('Entrenadoras: asistencia a mano, nunca con la cámara', () => {
  it('quien no usa la cámara inicia su turno desde el menú de su foto', async () => {
    const t = (await recepcion.get('/api/mi-perfil/turno')).datos;
    assert.equal(t.manual, true, 'sin la cámara activada, marca a mano');
    const r = await recepcion.post('/api/mi-perfil/turno/iniciar');
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal(r.datos.tipo, 'entrada');
    assert.equal(r.datos.abierto, true);
    const otra = await recepcion.post('/api/mi-perfil/turno/iniciar');
    assert.equal(otra.status, 400);
    assert.match(otra.datos.error, /Ya estás en turno/);
    const [[a]] = await ctx.pool.query('SELECT metodo FROM asistencias_personal WHERE id = ?', [r.datos.id]);
    assert.equal(a.metodo, 'Manual');
    await recepcion.post('/api/mi-perfil/turno/terminar');
  });

  it('quien marca con la cámara no puede iniciar el turno a mano', async () => {
    await ctx.pool.query('DELETE FROM asistencias_personal WHERE usuario_id = ?', [yo.id]);
    await ctx.pool.query('UPDATE usuarios SET asistencia_facial = 1 WHERE id = ?', [yo.id]);
    assert.equal((await recepcion.get('/api/mi-perfil/turno')).datos.manual, false);
    const r = await recepcion.post('/api/mi-perfil/turno/iniciar');
    assert.equal(r.status, 400);
    assert.match(r.datos.error, /la cámara/);
  });

  it('una entrenadora no puede activar la cámara y la cámara no la reconoce', async () => {
    const { nombreModelo } = require('../src/services/facial');
    const galeria = require('../src/services/facial/galeria');
    const p = Array.from({ length: 512 }, (_, i) => Math.sin(i * 7 + 2));
    const n = Math.hypot(...p);
    const PATRON = p.map(x => +(x / n).toFixed(6));
    await ctx.pool.query('UPDATE usuarios SET asistencia_facial = 1, descriptor_facial = ?, modelo_facial = ? WHERE id = ?', [JSON.stringify(PATRON), nombreModelo(), yo.id]);
    galeria.invalidar();
    assert.equal((await galeria.identificarPersonal(Float32Array.from(PATRON))).usuario_id, yo.id, 'como recepcionista la reconoce');

    await ctx.pool.query("UPDATE usuarios SET perfil = 'Entrenadora' WHERE id = ?", [yo.id]);
    galeria.invalidar();
    assert.equal(await galeria.identificarPersonal(Float32Array.from(PATRON)), null, 'como entrenadora, no');
    assert.equal((await recepcion.get('/api/mi-perfil/turno')).datos.manual, true, 'aunque tenga la opción activada, marca a mano');
    const r = await recepcion.put('/api/mi-perfil/asistencia-facial', { acepto: true });
    assert.equal(r.status, 400);
    assert.match(r.datos.error, /Iniciar mi turno/);
  });
});
