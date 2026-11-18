// Apoderados de menores: datos de contacto, aviso con foto en cada ingreso y acceso a "Mi cuenta".
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx, admin, email;
const nacimiento = (anios) => {
  const d = new Date(); d.setFullYear(d.getFullYear() - anios); d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const dniApoderado = () => String(42000000 + Math.floor(Math.random() * 999999));

before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  email = require('../src/services/emailService');
});
after(() => ctx.cerrar());

// Menor con membresía activa y su apoderado
async function menor({ edad = 9, apoderado = dniApoderado(), correo, aviso = true } = {}) {
  const m = await ctx.crearClienta({ conMembresia: true });
  await ctx.pool.query('UPDATE clientes SET fecha_nacimiento = ? WHERE id = ?', [nacimiento(edad), m.id]);
  correo = correo || `apoderado.${apoderado}@prueba.com`;
  const r = await admin.put(`/api/clientes/${m.id}/apoderado`, {
    apoderado_nombre: 'Rosa Apoderada Prueba', apoderado_documento: apoderado, apoderado_parentesco: 'Madre',
    apoderado_correo: correo, apoderado_telefono: '987654321', aviso_ingreso_apoderado: aviso
  });
  assert.equal(r.status, 200, JSON.stringify(r.datos));
  return { ...m, apoderado, correo };
}
const correosA = (destino) => (email.enviados || []).filter(c => c.to === destino);

describe('Apoderado: datos', () => {
  it('se guardan desde Clientes y quedan en la bitácora', async () => {
    const m = await menor();
    const [[c]] = await ctx.pool.query('SELECT apoderado_correo, apoderado_telefono, aviso_ingreso_apoderado FROM clientes WHERE id = ?', [m.id]);
    assert.deepEqual([c.apoderado_correo, c.apoderado_telefono, c.aviso_ingreso_apoderado], [m.correo, '987654321', 1]);
    const [[b]] = await ctx.pool.query("SELECT descripcion FROM bitacora WHERE entidad = 'clientes' AND entidad_id = ? ORDER BY id DESC LIMIT 1", [m.id]);
    assert.match(b.descripcion, /Aviso con foto al ingresar: autorizado/);
  });

  it('el aviso exige correo; una mayor de edad no lleva apoderado', async () => {
    const m = await ctx.crearClienta();
    await ctx.pool.query('UPDATE clientes SET fecha_nacimiento = ? WHERE id = ?', [nacimiento(10), m.id]);
    const base = { apoderado_nombre: 'Rosa Apoderada Prueba', apoderado_documento: dniApoderado(), apoderado_parentesco: 'Madre' };
    const sinCorreo = await admin.put(`/api/clientes/${m.id}/apoderado`, { ...base, aviso_ingreso_apoderado: true });
    assert.equal(sinCorreo.status, 400);
    assert.match(sinCorreo.datos.error, /correo del apoderado/);
    const malCorreo = await admin.put(`/api/clientes/${m.id}/apoderado`, { ...base, apoderado_correo: 'no-es-correo' });
    assert.equal(malCorreo.status, 400);
    const adulta = await ctx.crearClienta();
    await ctx.pool.query('UPDATE clientes SET fecha_nacimiento = ? WHERE id = ?', [nacimiento(30), adulta.id]);
    assert.equal((await admin.put(`/api/clientes/${adulta.id}/apoderado`, base)).status, 400);
  });

  it('el apoderado puede ser otro familiar escrito (Tía, Abuela), solo con letras y hasta 20', async () => {
    const m = await ctx.crearClienta();
    await ctx.pool.query('UPDATE clientes SET fecha_nacimiento = ? WHERE id = ?', [nacimiento(12), m.id]);
    const base = { apoderado_nombre: 'Rosa Apoderada Prueba', apoderado_documento: dniApoderado() };
    const ok = await admin.put(`/api/clientes/${m.id}/apoderado`, { ...base, apoderado_parentesco: 'Abuela materna' });
    assert.equal(ok.status, 200, JSON.stringify(ok.datos));
    const [[c]] = await ctx.pool.query('SELECT apoderado_parentesco FROM clientes WHERE id = ?', [m.id]);
    assert.equal(c.apoderado_parentesco, 'Abuela materna');
    for (const malo of ['', 'Tí', 'Tía<script>', 'x'.repeat(21), 'Tío 2']) {
      assert.equal((await admin.put(`/api/clientes/${m.id}/apoderado`, { ...base, apoderado_parentesco: malo })).status, 400, `"${malo}" no pasa`);
    }
  });

  it('la inscripción de un menor guarda el contacto del apoderado', async () => {
    const [[plan]] = await ctx.pool.query("SELECT nombre FROM membresias WHERE estado = 'Activo' LIMIT 1");
    const dni = String(75000000 + Math.floor(Math.random() * 999999));
    const r = await admin.post('/api/inscripcion', {
      acepta_terminos: true, documento: dni, nombre: 'Nene Prueba Inscrito', fecha_nacimiento: nacimiento(8), membresia_tipo: plan.nombre, metodo_pago: 'Efectivo',
      apoderado_nombre: 'Carmen Ruiz Soto', apoderado_documento: '40123456', apoderado_parentesco: 'Madre',
      apoderado_correo: 'Carmen.Ruiz@Prueba.com', apoderado_telefono: '+51 912 345 678', aviso_ingreso_apoderado: true
    });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const [[c]] = await ctx.pool.query('SELECT apoderado_correo, apoderado_telefono, aviso_ingreso_apoderado FROM clientes WHERE documento = ?', [dni]);
    assert.deepEqual([c.apoderado_correo, c.apoderado_telefono, c.aviso_ingreso_apoderado], ['carmen.ruiz@prueba.com', '912345678', 1]);
  });
});

describe('Apoderado: inscripción de menor', () => {
  it('un menor sin celular ni correo propios se inscribe; la bienvenida llega al apoderado', async () => {
    const [[plan]] = await ctx.pool.query("SELECT nombre FROM membresias WHERE estado = 'Activo' LIMIT 1");
    const dni = String(76000000 + Math.floor(Math.random() * 999999));
    const correo = `papa.${dni}@prueba.com`;
    const r = await admin.post('/api/inscripcion', {
      acepta_terminos: true, documento: dni, nombre: 'Thiago Prueba Sin Correo', fecha_nacimiento: nacimiento(7), membresia_tipo: plan.nombre, metodo_pago: 'Efectivo',
      telefono: '', correo: '', direccion: '',
      apoderado_nombre: 'Jorge Prueba Padre', apoderado_documento: '40999888', apoderado_parentesco: 'Padre', apoderado_correo: correo, apoderado_telefono: '998877665'
    });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const [[c]] = await ctx.pool.query('SELECT telefono, correo, apoderado_correo FROM clientes WHERE documento = ?', [dni]);
    assert.deepEqual([c.telefono, c.correo, c.apoderado_correo], [null, null, correo]);
    for (let i = 0; i < 50 && !correosA(correo).length; i++) await new Promise(ok => setTimeout(ok, 100)); // se envía en segundo plano
    assert.ok(correosA(correo).length, 'la bienvenida le llegó al apoderado');
  });
});

describe('Apoderado: aviso de ingreso', () => {
  it('ingreso en recepción: correo al apoderado con la hora (sin foto) y constancia', async () => {
    const m = await menor();
    const r = await admin.post('/api/asistencias/registrar', { cliente_id: m.id, metodo: 'Manual' });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const [c] = correosA(m.correo);
    assert.ok(c, 'llegó el aviso');
    assert.match(c.subject, /ingresó a GIRL FIT/);
    assert.match(c.html, /Fecha y hora/);
    assert.match(c.html, /En recepción/);
    assert.equal(c.attachments.length, 0, 'sin cámara no hay foto');
    const [[a]] = await ctx.pool.query("SELECT aviso_apoderado_en FROM asistencias WHERE cliente_id = ? AND estado = 'Ingreso Exitoso'", [m.id]);
    assert.ok(a.aviso_apoderado_en, 'queda la constancia del envío');
  });

  it('ingreso facial: la foto va recortada al rostro (360×360) y no se guarda', async () => {
    const sharp = require('sharp');
    const m = await menor();
    const cuadro = await sharp({ create: { width: 640, height: 480, channels: 3, background: { r: 200, g: 120, b: 150 } } }).jpeg().toBuffer();
    const asistencia = require('../src/services/asistenciaService');
    const r = await asistencia.registrarIngreso(m.id, 'Facial', { foto: { jpeg: cuadro, caja: [280, 150, 360, 250] } });
    assert.equal(r.estado, 'Aprobado');
    const [c] = correosA(m.correo);
    assert.match(c.html, /Reconocimiento facial/);
    assert.match(c.html, /cid:foto-ingreso/);
    const [foto] = c.attachments;
    assert.equal(foto.cid, 'foto-ingreso');
    const meta = await sharp(foto.content).metadata();
    assert.deepEqual([meta.width, meta.height], [360, 360]);
    const [[fila]] = await ctx.pool.query("SELECT * FROM asistencias WHERE id = ?", [r.registro]);
    assert.ok(!Object.values(fila).some(v => Buffer.isBuffer(v)), 'la asistencia no guarda imágenes');
  });

  it('sin la ubicación del rostro no se envía el cuadro completo de la cámara', async () => {
    const sharp = require('sharp');
    const m = await menor();
    const cuadro = await sharp({ create: { width: 640, height: 480, channels: 3, background: '#888' } }).jpeg().toBuffer();
    await require('../src/services/asistenciaService').registrarIngreso(m.id, 'Facial', { foto: { jpeg: cuadro } });
    const [c] = correosA(m.correo);
    assert.ok(c);
    assert.equal(c.attachments.length, 0);
  });

  it('sin autorización del apoderado no se envía nada', async () => {
    const m = await menor({ aviso: false });
    await admin.post('/api/asistencias/registrar', { cliente_id: m.id, metodo: 'Manual' });
    assert.equal(correosA(m.correo).length, 0);
  });
});

describe('Apoderado: Mi cuenta', () => {
  const entrar = (web, documento) => ctx.entrarMiCuenta(web, documento);

  it('con su DNI ve a todos los menores a su cargo, y a nadie más', async () => {
    const dni = dniApoderado();
    const hijo1 = await menor({ apoderado: dni, edad: 8 });
    const hijo2 = await menor({ apoderado: dni, edad: 13, correo: hijo1.correo });
    const otro = await menor();
    const web = ctx.cliente();
    const r = await entrar(web, dni);
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.deepEqual(r.datos.cuentas.map(c => c.id).sort(), [hijo1.id, hijo2.id].sort());
    assert.ok(r.datos.cuentas.every(c => c.menor));
    assert.equal(r.datos.apoderado.correo, hijo1.correo);
    assert.equal(r.datos.apoderado.aviso_ingreso, true);
    const segundo = await web.get(`/api/publico/mi-cuenta?cliente=${hijo2.id}`);
    assert.equal(segundo.status, 200);
    assert.equal(segundo.datos.id, hijo2.id);
    assert.equal((await web.get(`/api/publico/mi-cuenta?cliente=${otro.id}`)).status, 403, 'no puede ver a otro menor');
  });

  it('el código para crear su contraseña llega a su correo de apoderado', async () => {
    const m = await menor();
    const web = ctx.cliente();
    const r1 = await web.post('/api/publico/mi-cuenta/codigo', { usuario: m.apoderado });
    assert.equal(r1.status, 200);
    assert.ok(r1.datos.correo.endsWith('@prueba.com'));
    assert.ok(!r1.datos.correo.includes(m.apoderado), 'correo oculto');
  });

  it('con su contraseña ve a todas las menores a su cargo, aunque registrara correos distintos', async () => {
    const dni = dniApoderado();
    const a = await menor({ apoderado: dni });
    const b = await menor({ apoderado: dni, correo: `otro.${dni}@prueba.com` });
    const r = await entrar(ctx.cliente(), dni);
    assert.deepEqual(r.datos.cuentas.map(c => c.id).sort(), [a.id, b.id].sort());
  });

  it('si el apoderado también es socia con el mismo correo, ve su cuenta y la del menor', async () => {
    const madre = await ctx.crearClienta({ conMembresia: true });
    const correo = `mama.${madre.dni}@prueba.com`;
    await ctx.pool.query('UPDATE clientes SET correo = ?, telefono = ? WHERE id = ?', [correo, '9' + madre.dni, madre.id]);
    const hija = await menor({ apoderado: madre.dni, correo });
    const r = await entrar(ctx.cliente(), madre.dni);
    assert.deepEqual(r.datos.cuentas.map(c => c.id), [madre.id, hija.id]);
    assert.equal(r.datos.id, madre.id, 'primero su propia cuenta');
    assert.equal(r.datos.apoderado, null);
  });

  it('con un correo que no está registrado no se envía código', async () => {
    await menor();
    const r = await ctx.cliente().post('/api/publico/mi-cuenta/codigo', { usuario: 'otra.persona.desconocida@persona.com' });
    assert.equal(r.status, 404);
  });
});
