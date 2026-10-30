// "Mi cuenta" de las clientas en la página web: ingreso con DNI o correo + contraseña y resumen de SUS datos.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');
const { enmascarar, MAX_INTENTOS } = require('../src/services/miCuentaService');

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

const ingresar = (navegador, s) => ctx.entrarMiCuenta(navegador, s.dni);
const crearClave = (web, usuario, password = 'MiClave2026', codigo = '123456', extra = {}) =>
  web.post('/api/publico/mi-cuenta/clave', { usuario, codigo, password, ...extra });

describe('Mi cuenta: ingreso con contraseña', () => {
  it('oculta el correo al indicar a dónde llegó el código', () => {
    assert.equal(enmascarar('gabriela@gmail.com'), 'g******a@gmail.com');
    assert.equal(enmascarar('ab@x.pe'), 'a*b@x.pe');
  });

  it('la primera vez crea su contraseña con el código del correo; después entra con DNI o correo y la contraseña', async () => {
    const s = await socia();
    const web = ctx.cliente();
    const sinClave = await web.post('/api/publico/mi-cuenta/ingresar', { usuario: s.dni, password: 'loquesea123' });
    assert.equal(sinClave.status, 409, 'aún no tiene contraseña');
    assert.match(sinClave.datos.error, /crear una contraseña nueva/);

    const codigo = await web.post('/api/publico/mi-cuenta/codigo', { usuario: s.dni });
    assert.equal(codigo.status, 200, JSON.stringify(codigo.datos));
    assert.equal(codigo.datos.tiene_clave, false);
    assert.ok(!codigo.datos.correo.includes(s.dni), 'no muestra el correo completo');
    assert.equal((await crearClave(web, s.dni, 'corta')).status, 400, 'contraseña débil');
    assert.equal((await crearClave(web, s.dni, 'MiClave2026', '000000')).status, 400, 'código incorrecto');
    const creada = await crearClave(web, s.dni);
    assert.equal(creada.status, 200, JSON.stringify(creada.datos));
    assert.equal(creada.datos.id, s.id, 'al crearla ya entra');

    const [[fila]] = await ctx.pool.query('SELECT password_hash FROM mi_cuenta_claves WHERE documento = ?', [s.dni]);
    assert.ok(fila.password_hash.startsWith('$2'), 'se guarda cifrada');
    assert.ok(!fila.password_hash.includes('MiClave2026'));

    const conDni = await ctx.cliente().post('/api/publico/mi-cuenta/ingresar', { usuario: s.dni, password: 'MiClave2026' });
    assert.equal(conDni.status, 200);
    const conCorreo = await ctx.cliente().post('/api/publico/mi-cuenta/ingresar', { usuario: s.correo.toUpperCase(), password: 'MiClave2026' });
    assert.equal(conCorreo.status, 200);
    assert.equal(conCorreo.datos.id, s.id);
  });

  it('contraseña equivocada o DNI desconocido: el mismo mensaje, sin decir cuál falló', async () => {
    const s = await socia();
    const web = ctx.cliente();
    await ctx.entrarMiCuenta(ctx.cliente(), s.dni);
    const mala = await web.post('/api/publico/mi-cuenta/ingresar', { usuario: s.dni, password: 'Otra12345' });
    const nadie = await web.post('/api/publico/mi-cuenta/ingresar', { usuario: '10000001', password: 'Otra12345' });
    assert.equal(mala.status, 401);
    assert.equal(nadie.status, 401);
    assert.equal(mala.datos.error, nadie.datos.error);
    assert.equal((await web.get('/api/publico/mi-cuenta')).status, 401);
  });

  it('5 intentos fallidos bloquean el ingreso; con el código del correo crea otra y vuelve a entrar', async () => {
    const s = await socia();
    await ctx.entrarMiCuenta(ctx.cliente(), s.dni);
    const web = ctx.cliente();
    for (let i = 0; i < MAX_INTENTOS - 1; i++) {
      assert.equal((await web.post('/api/publico/mi-cuenta/ingresar', { usuario: s.dni, password: 'Mala12345' })).status, 401);
    }
    assert.equal((await web.post('/api/publico/mi-cuenta/ingresar', { usuario: s.dni, password: 'Mala12345' })).status, 429);
    const bloqueada = await web.post('/api/publico/mi-cuenta/ingresar', { usuario: s.dni, password: 'Clave1234' });
    assert.equal(bloqueada.status, 429, 'ni con la correcta mientras dure el bloqueo');
    assert.match(bloqueada.datos.error, /Espera \d+ min/);

    assert.equal((await web.post('/api/publico/mi-cuenta/codigo', { usuario: s.dni })).datos.tiene_clave, true);
    assert.equal((await crearClave(web, s.dni, 'Nueva2026')).status, 200);
    assert.equal((await ctx.cliente().post('/api/publico/mi-cuenta/ingresar', { usuario: s.dni, password: 'Nueva2026' })).status, 200);
  });

  it('crear una contraseña nueva cierra la sesión guardada en sus otros dispositivos', async () => {
    const s = await socia();
    assert.equal((await ctx.entrarMiCuenta(ctx.cliente(), s.dni, { recordar: true })).status, 200);
    const [[antes]] = await ctx.pool.query('SELECT COUNT(*) AS n FROM mi_cuenta_dispositivos WHERE documento = ?', [s.dni]);
    assert.equal(antes.n, 1);
    const web = ctx.cliente();
    await web.post('/api/publico/mi-cuenta/codigo', { usuario: s.dni });
    assert.equal((await crearClave(web, s.dni)).status, 200);
    const [[despues]] = await ctx.pool.query('SELECT COUNT(*) AS n FROM mi_cuenta_dispositivos WHERE documento = ?', [s.dni]);
    assert.equal(despues.n, 0);
  });

  it('un correo que usan varias personas pide entrar con el DNI', async () => {
    const a = await socia();
    const b = await socia();
    // La socia y el apoderado de otra clienta (otra persona) registraron el mismo correo
    await ctx.pool.query('UPDATE clientes SET apoderado_documento = ?, apoderado_correo = ? WHERE id = ?', ['4' + b.dni.slice(1), a.correo, b.id]);
    const r = await ctx.cliente().post('/api/publico/mi-cuenta/codigo', { usuario: a.correo });
    assert.equal(r.status, 409);
    assert.match(r.datos.error, /DNI/);
    assert.equal((await ctx.cliente().post('/api/publico/mi-cuenta/ingresar', { usuario: a.correo, password: 'x' })).status, 409);
  });

  it('sin correo registrado no puede crear su contraseña y se le pide acercarse a recepción', async () => {
    const s = await socia();
    await ctx.pool.query('UPDATE clientes SET correo = NULL WHERE id = ?', [s.id]);
    const r = await ctx.cliente().post('/api/publico/mi-cuenta/codigo', { usuario: s.dni });
    assert.equal(r.status, 409);
    assert.match(r.datos.error, /recepción/);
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
