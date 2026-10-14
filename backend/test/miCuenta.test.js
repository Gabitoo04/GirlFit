// "Mi cuenta" de las clientas en la página web: ingreso con DNI + código al correo y resumen de SUS datos.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');
const { enmascarar } = require('../src/services/miCuentaService');

let ctx;
before(async () => { ctx = await iniciar(); });
after(() => ctx.cerrar());

// Clienta con correo y celular propios (el código se envía a ese correo)
async function socia(opciones = {}) {
  const c = await ctx.crearClienta({ conMembresia: true, ...opciones });
  const correo = `micuenta.${c.dni}@prueba.com`;
  const celular = '9' + c.dni;
  await ctx.pool.query('UPDATE clientes SET correo = ?, telefono = ? WHERE id = ?', [correo, celular, c.id]);
  return { ...c, correo, celular };
}

async function ingresar(navegador, s) {
  const r1 = await navegador.post('/api/publico/mi-cuenta/codigo', { documento: s.dni, contacto: s.celular });
  assert.equal(r1.status, 200, JSON.stringify(r1.datos));
  return navegador.post('/api/publico/mi-cuenta/ingresar', { documento: s.dni, contacto: s.celular, codigo: '123456' });
}

describe('Mi cuenta: ingreso', () => {
  it('oculta el correo al indicar a dónde llegó el código', () => {
    assert.equal(enmascarar('gabriela@gmail.com'), 'g******a@gmail.com');
    assert.equal(enmascarar('ab@x.pe'), 'a*b@x.pe');
  });

  it('el código solo se envía si el celular o correo coincide con el DNI', async () => {
    const s = await socia();
    const web = ctx.cliente();
    const mal = await web.post('/api/publico/mi-cuenta/codigo', { documento: s.dni, contacto: '999999999' });
    assert.equal(mal.status, 404);
    const otroCorreo = await web.post('/api/publico/mi-cuenta/codigo', { documento: s.dni, contacto: 'otra@prueba.com' });
    assert.equal(otroCorreo.status, 404);
    const bien = await web.post('/api/publico/mi-cuenta/codigo', { documento: s.dni, contacto: s.correo.toUpperCase() });
    assert.equal(bien.status, 200);
    assert.ok(!bien.datos.correo.includes(s.dni), 'no muestra el correo completo');
    assert.ok(bien.datos.vence_minutos > 0);
  });

  it('acepta el celular con +51 o espacios', async () => {
    const s = await socia();
    const r = await ctx.cliente().post('/api/publico/mi-cuenta/codigo', { documento: s.dni, contacto: `+51 ${s.celular.slice(0, 3)} ${s.celular.slice(3)}` });
    assert.equal(r.status, 200);
  });

  it('sin correo registrado no puede entrar y se le pide acercarse a recepción', async () => {
    const s = await socia();
    await ctx.pool.query('UPDATE clientes SET correo = NULL WHERE id = ?', [s.id]);
    const r = await ctx.cliente().post('/api/publico/mi-cuenta/codigo', { documento: s.dni, contacto: s.celular });
    assert.equal(r.status, 409);
    assert.match(r.datos.error, /recepción/);
  });

  it('con un código incorrecto no entra', async () => {
    const s = await socia();
    const web = ctx.cliente();
    await web.post('/api/publico/mi-cuenta/codigo', { documento: s.dni, contacto: s.celular });
    const r = await web.post('/api/publico/mi-cuenta/ingresar', { documento: s.dni, contacto: s.celular, codigo: '000000' });
    assert.equal(r.status, 400);
    assert.equal((await web.get('/api/publico/mi-cuenta')).status, 401);
  });

  it('sin ingresar no se ve ninguna cuenta', async () => {
    const r = await ctx.cliente().get('/api/publico/mi-cuenta');
    assert.equal(r.status, 401);
  });
});

describe('Mi cuenta: resumen', () => {
  it('muestra solo los datos de la clienta: membresía, rutina, asistencias y pagos', async () => {
    const s = await socia({ dias: 5 });
    const otra = await socia();
    await ctx.pool.query("INSERT INTO pagos (cliente_id, concepto, monto, metodo_pago) VALUES (?, 'Mensualidad mía', 100, 'Yape'), (?, 'Mensualidad de otra', 80, 'Efectivo')", [s.id, otra.id]);
    await ctx.pool.query("INSERT INTO asistencias (cliente_id, estado) VALUES (?, 'Ingreso Exitoso'), (?, 'Ingreso Exitoso')", [s.id, otra.id]);
    const ejercicios = JSON.stringify([
      { diaSemana: 3, musculos: [{ nombre: 'Piernas', ejercicios: ['Sentadilla', 'Prensa'] }] },
      { diaSemana: 1, musculos: [{ nombre: 'Espalda', ejercicios: ['Remo'] }] }
    ]);
    const [rut] = await ctx.pool.query("INSERT INTO rutinas (nombre, dias_semana, grupos_musculares, ejercicios, estado) VALUES ('Rutina Mi Cuenta', 'Lunes y miércoles', 'Tren inferior', ?, 'Activa')", [ejercicios]);
    await ctx.pool.query("INSERT INTO cliente_rutinas (cliente_id, rutina_id, desde, observaciones) VALUES (?, ?, CURDATE(), 'Calienta 10 minutos')", [s.id, rut.insertId]);

    const web = ctx.cliente();
    const r = await ingresar(web, s);
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const d = r.datos;
    assert.equal(d.nombre, `Clienta Prueba ${s.dni}`);
    assert.equal(d.membresia.situacion, 'Por vencer');
    assert.equal(d.membresia.dias_restantes, 5);
    assert.equal(d.rutina.nombre, 'Rutina Mi Cuenta');
    assert.equal(d.rutina.indicaciones, 'Calienta 10 minutos');
    assert.deepEqual(d.rutina.dias.map(x => x.dia), ['Lunes', 'Miércoles'], 'ordenada por día de la semana');
    assert.deepEqual(d.rutina.dias[1].musculos[0].ejercicios, ['Sentadilla', 'Prensa']);
    assert.equal(d.asistencias.length, 1);
    assert.equal(d.asistencias_mes, 1);
    assert.deepEqual(d.pagos.map(p => p.concepto), ['Mensualidad mía']);
    assert.equal(d.pagos[0].monto, 100);
    assert.equal(d.biometria, false);

    // La sesión queda guardada: al volver a la página se ve el mismo resumen
    const otraVez = await web.get('/api/publico/mi-cuenta');
    assert.equal(otraVez.status, 200);
    assert.equal(otraVez.datos.nombre, d.nombre);
  });

  it('una membresía vencida aparece como vencida, sin días restantes', async () => {
    const s = await socia();
    await ctx.pool.query("UPDATE clientes_membresias SET fecha_inicio = CURDATE() - INTERVAL 40 DAY, fecha_vencimiento = CURDATE() - INTERVAL 10 DAY WHERE cliente_id = ?", [s.id]);
    const r = await ingresar(ctx.cliente(), s);
    assert.equal(r.datos.membresia.situacion, 'Vencida');
    assert.equal(r.datos.membresia.dias_restantes, 0);
    assert.equal(r.datos.rutina, null);
  });

  it('al salir ya no se ve la cuenta', async () => {
    const s = await socia();
    const web = ctx.cliente();
    await ingresar(web, s);
    assert.equal((await web.post('/api/publico/mi-cuenta/salir')).status, 200);
    assert.equal((await web.get('/api/publico/mi-cuenta')).status, 401);
  });

  it('si el personal tiene el sistema abierto en el mismo navegador, su sesión se conserva', async () => {
    const s = await socia();
    const navegador = await ctx.cliente().login('admin');
    const r = await ingresar(navegador, s);
    assert.equal(r.status, 200);
    assert.equal((await navegador.get('/api/publico/mi-cuenta')).status, 200);
    assert.equal((await navegador.get('/api/clientes')).status, 200, 'el personal sigue conectado');
    await navegador.post('/api/publico/mi-cuenta/salir');
    assert.equal((await navegador.get('/api/clientes')).status, 200, 'salir de Mi cuenta no cierra la sesión del personal');
  });

  it('la sesión de la clienta no da acceso al sistema', async () => {
    const s = await socia();
    const web = ctx.cliente();
    await ingresar(web, s);
    assert.equal((await web.get('/api/clientes')).status, 401);
  });
});
