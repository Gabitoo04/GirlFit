// Alerta de permanencia de las clientas (una asistencia por visita) y turno del personal siempre a mano
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const { iniciar } = require('./helpers/entorno');

let ctx, recepcion, yo;
const email = () => require('../src/services/emailService');
const asistencia = () => require('../src/services/asistenciaService');
const { LIMITE_MINUTOS } = require('../src/services/permanenciaService');
const clientas = [];

const correosA = (destino) => (email().enviados || []).filter(c => c.to === destino && /descansa/i.test(c.subject));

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
// Pasada la medianoche, un ingreso de hace más de 3 horas cae en el día anterior: esas pruebas se saltan
const cercaMedianoche = async (minutos) => (await ctx.pool.query('SELECT TIMESTAMPDIFF(MINUTE, CURDATE(), NOW()) AS m'))[0][0].m < minutos + 10;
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
      await ctx.pool.query("UPDATE usuarios SET perfil = 'Recepcionista' WHERE id = ?", [yo.id]);
      await ctx.pool.query('DELETE FROM asistencias_personal WHERE usuario_id = ?', [yo.id]);
    }
  } finally {
    await ctx.cerrar();
  }
});

describe('Alerta de permanencia', () => {
  it('el límite es 3 horas (igual que la salida automática)', () => {
    assert.equal(LIMITE_MINUTOS, 180);
  });

  it('pasado el límite, la cámara no crea otra asistencia: envía UN correo con la foto y avisa en la campana', async (t) => {
    if (await cercaMedianoche(LIMITE_MINUTOS + 5)) return t.skip('muy cerca de la medianoche: el ingreso de prueba caería en el día anterior');
    const c = await clientaDentro(LIMITE_MINUTOS + 5);
    const jpeg = await sharp({ create: { width: 640, height: 480, channels: 3, background: '#d6578f' } }).jpeg().toBuffer();
    const r = await asistencia().registrarIngreso(c.id, 'Facial', { foto: { jpeg, caja: [200, 120, 360, 300] } });
    assert.equal(r.estado, 'Duplicado');
    assert.equal(r.fueraHorario, true, 'en la pantalla de la cámara sale "Fuera de horario"');
    const [[{ n }]] = await ctx.pool.query('SELECT COUNT(*) AS n FROM asistencias WHERE cliente_id = ?', [c.id]);
    assert.equal(n, 1, 'sigue habiendo una sola asistencia');

    const correos = correosA(c.correo);
    assert.equal(correos.length, 1);
    assert.match(correos[0].html, /Tienes más de 3 horas entrenando/);
    assert.match(correos[0].html, /vuelve mañana/);
    assert.equal(correos[0].attachments.filter(a => a.cid === 'foto-permanencia').length, 1, 'lleva la foto de la cámara');
    assert.ok(await alertaDe(c.asistencia), 'queda marcada en la asistencia');

    const [[aviso]] = await ctx.pool.query('SELECT titulo, detalle, opcion FROM notificaciones WHERE clave = ?', [`permanencia:${c.asistencia}`]);
    assert.match(aviso.titulo, /Lucía Pérez lleva más de 3 horas entrenando/);
    assert.match(aviso.detalle, /se le envió un correo/);
    assert.equal(aviso.opcion, 'asistencias');

    // Vuelve a pasar frente a la cámara: no se le satura con más correos
    await asistencia().registrarIngreso(c.id, 'Facial', { foto: { jpeg, caja: [200, 120, 360, 300] } });
    assert.equal(correosA(c.correo).length, 1);
  });

  it('antes del límite, solo se ignora (ni correo ni aviso)', async (t) => {
    if (await cercaMedianoche(40)) return t.skip('muy cerca de la medianoche: el ingreso de prueba caería en el día anterior');
    const c = await clientaDentro(40);
    const r = await asistencia().registrarIngreso(c.id, 'Facial');
    assert.equal(r.estado, 'Duplicado');
    assert.ok(!r.fueraHorario, 'sale "Ya se registró hoy"');
    assert.equal(correosA(c.correo).length, 0);
    assert.equal(await alertaDe(c.asistencia), null);
  });

  it('solo la cámara dispara la alerta (no el registro manual ni la huella)', async () => {
    const c = await clientaDentro(LIMITE_MINUTOS + 10);
    await asistencia().registrarIngreso(c.id, 'Manual');
    await asistencia().registrarIngreso(c.id, 'Biométrico');
    assert.equal(correosA(c.correo).length, 0);
  });

  it('con la salida automática ya marcada (pasó las 3 h), si la cámara la ve igual se le avisa, sin otra asistencia', async (t) => {
    if (await cercaMedianoche(LIMITE_MINUTOS + 20)) return t.skip('muy cerca de la medianoche: el ingreso de prueba caería en el día anterior');
    const c = await clientaDentro(LIMITE_MINUTOS + 20, { salida: true });
    const r = await asistencia().registrarIngreso(c.id, 'Facial');
    assert.equal(r.estado, 'Duplicado');
    assert.equal(r.fueraHorario, true);
    assert.match(r.notas, /lleva más de 3 horas/);
    assert.equal(correosA(c.correo).length, 1, 'le llega la alerta de permanencia');
    const [filas] = await ctx.pool.query("SELECT id FROM asistencias WHERE cliente_id = ? AND estado = 'Ingreso Exitoso'", [c.id]);
    assert.equal(filas.length, 1);
  });

  it('menor con aviso autorizado: el correo con la foto le llega a ella y también a su apoderado', async (t) => {
    if (await cercaMedianoche(LIMITE_MINUTOS + 5)) return t.skip('muy cerca de la medianoche: el ingreso de prueba caería en el día anterior');
    const c = await clientaDentro(LIMITE_MINUTOS + 5);
    const apoderado = `apod${c.dni}@girlfit.test`;
    await ctx.pool.query('UPDATE clientes SET apoderado_correo = ?, apoderado_nombre = ?, aviso_ingreso_apoderado = 1 WHERE id = ?', [apoderado, 'Rosa Soto', c.id]);
    const jpeg = await sharp({ create: { width: 640, height: 480, channels: 3, background: '#d6578f' } }).jpeg().toBuffer();
    await asistencia().registrarIngreso(c.id, 'Facial', { foto: { jpeg, caja: [200, 120, 360, 300] } });
    assert.equal(correosA(c.correo).length, 1, 'a ella');
    const alApoderado = (email().enviados || []).filter(m => m.to === apoderado && /fuera de horario/.test(m.subject));
    assert.equal(alApoderado.length, 1, 'y a su apoderado');
    assert.match(alApoderado[0].html, /Hola Rosa/);
    assert.equal(alApoderado[0].attachments.filter(a => a.cid === 'foto-permanencia').length, 1, 'con la foto');
  });

  it('sin correo propio, se marca igual y recepción ve que debe avisarle', async (t) => {
    if (await cercaMedianoche(LIMITE_MINUTOS + 5)) return t.skip('muy cerca de la medianoche: el ingreso de prueba caería en el día anterior');
    const c = await clientaDentro(LIMITE_MINUTOS + 1);
    await ctx.pool.query('UPDATE clientes SET correo = NULL WHERE id = ?', [c.id]);
    await asistencia().registrarIngreso(c.id, 'Facial');
    assert.ok(await alertaDe(c.asistencia));
    const [[aviso]] = await ctx.pool.query('SELECT detalle FROM notificaciones WHERE clave = ?', [`permanencia:${c.asistencia}`]);
    assert.match(aviso.detalle, /no tiene correo/);
  });
});

describe('Personal: el turno siempre se inicia a mano', () => {
  it('quien tiene perfil de entrenadora también inicia su turno desde el menú de su foto', async () => {
    await ctx.pool.query("UPDATE usuarios SET perfil = 'Entrenadora' WHERE id = ?", [yo.id]);
    await ctx.pool.query('DELETE FROM asistencias_personal WHERE usuario_id = ?', [yo.id]);
    const t = (await recepcion.get('/api/mi-perfil/turno')).datos;
    assert.equal(t.manual, true, 'todo el personal marca a mano');
    const r = await recepcion.post('/api/mi-perfil/turno/iniciar');
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal(r.datos.tipo, 'entrada');
    assert.equal(r.datos.abierto, true);
    const otra = await recepcion.post('/api/mi-perfil/turno/iniciar');
    assert.equal(otra.status, 400);
    assert.match(otra.datos.error, /Ya estás en turno/);
    const [[a]] = await ctx.pool.query('SELECT metodo FROM asistencias_personal WHERE id = ?', [r.datos.id]);
    assert.equal(a.metodo, 'Manual');
    assert.equal((await recepcion.post('/api/mi-perfil/turno/terminar')).status, 200);
  });
});
