// Asistencia, permisos por perfil y seguridad de la sesión.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar, CREDENCIALES } = require('./helpers/entorno');

let ctx, admin;

before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
});
after(() => ctx.cerrar());

describe('Asistencia', () => {
  it('registra el ingreso con membresía vigente y no lo duplica el mismo día', async () => {
    const c = await ctx.crearClienta({ conMembresia: true });
    const r1 = await admin.post('/api/asistencias/registrar', { cliente_id: c.id, metodo: 'Manual' });
    assert.equal(r1.status, 200, JSON.stringify(r1.datos));
    const r2 = await admin.post('/api/asistencias/registrar', { cliente_id: c.id, metodo: 'Manual' });
    assert.equal(r2.status, 409);
    assert.equal(r2.datos.yaRegistrado, true);
  });

  it('niega el ingreso sin membresía vigente', async () => {
    const c = await ctx.crearClienta();
    const r = await admin.post('/api/asistencias/registrar', { cliente_id: c.id, metodo: 'Manual' });
    assert.equal(r.status, 403);
  });
});

describe('Permisos por perfil (perfil_opciones)', () => {
  it('sin sesión todo /api interno responde 401', async () => {
    const anonimo = ctx.cliente();
    for (const u of ['/api/clientes', '/api/pagos', '/api/usuarios', '/api/dashboard/stats']) {
      assert.equal((await anonimo.get(u)).status, 401, u);
    }
  });

  it('Recepcionista solo entra a los módulos de su perfil, y el cambio aplica al instante', async () => {
    const recepcion = await ctx.cliente().login('recepcion');
    assert.equal((await recepcion.get('/api/dashboard/stats')).status, 200);
    assert.equal((await recepcion.get('/api/usuarios')).status, 403);

    // El Admin le da el módulo "usuarios" desde Perfiles
    const [[perfil]] = await ctx.pool.query("SELECT id, nombre, descripcion FROM perfiles WHERE nombre = 'Recepcionista'");
    const [actuales] = await ctx.pool.query('SELECT opcion_id FROM perfil_opciones WHERE perfil_id = ?', [perfil.id]);
    const [[usuarios]] = await ctx.pool.query("SELECT id FROM opciones WHERE ruta = 'usuarios'");
    const opciones = [...actuales.map(o => o.opcion_id), usuarios.id];
    const r = await admin.put(`/api/perfiles/${perfil.id}`, { nombre: perfil.nombre, descripcion: perfil.descripcion, estado: 'Activo', opciones });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal((await recepcion.get('/api/usuarios')).status, 200);

    // Se revierte
    await admin.put(`/api/perfiles/${perfil.id}`, { nombre: perfil.nombre, descripcion: perfil.descripcion, estado: 'Activo', opciones: actuales.map(o => o.opcion_id) });
    assert.equal((await recepcion.get('/api/usuarios')).status, 403);
  });
});

describe('Seguridad de la sesión', () => {
  it('rutas /api inexistentes responden 404 en JSON', async () => {
    const r = await admin.get('/api/no-existe');
    assert.equal(r.status, 404);
    assert.equal(r.datos.error, 'Ruta no encontrada');
  });

  it('la recuperación responde igual exista o no el correo', async () => {
    const anonimo = ctx.cliente();
    const a = await anonimo.post('/api/recuperar', { correo: 'nadie@girlfit.test' });
    const b = await anonimo.post('/api/recuperar', { correo: CREDENCIALES.recepcion.correo });
    assert.equal(a.status, 200);
    assert.equal(a.datos.message, b.datos.message);
  });

  it('un código de recuperación se inutiliza tras 5 intentos fallidos', async () => {
    const anonimo = ctx.cliente();
    const [[cod]] = await ctx.pool.query(
      'SELECT c.codigo FROM codigos_recuperacion c JOIN usuarios u ON u.id = c.usuario_id WHERE u.correo = ? AND c.usado = 0', [CREDENCIALES.recepcion.correo]);
    const malo = cod.codigo === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) await anonimo.post('/api/verificar-codigo', { correo: CREDENCIALES.recepcion.correo, codigo: malo });
    const r = await anonimo.post('/api/verificar-codigo', { correo: CREDENCIALES.recepcion.correo, codigo: cod.codigo });
    assert.equal(r.status, 400);
  });

  // Trabajador temporal propio (no se tocan las cuentas que usan las demás pruebas)
  async function trabajador(perfil = 'Recepcionista') {
    const correo = `sesion${Date.now()}${Math.floor(Math.random() * 1000)}@girlfit.test`, password = 'Clave12345';
    const [r] = await ctx.pool.query("INSERT INTO usuarios (nombre, correo, password_hash, perfil, estado) VALUES ('Sesión Prueba', ?, ?, ?, 'Activo')",
      [correo, await require('bcryptjs').hash(password, 10), perfil]);
    const entrar = async () => {
      const c = ctx.cliente();
      const l = await c.post('/api/login', { correo, password });
      assert.equal(l.status, 200, JSON.stringify(l.datos));
      return c;
    };
    return { id: r.insertId, password, entrar };
  }

  it('desactivar a un trabajador cierra su sesión abierta', async () => {
    const t = await trabajador();
    const sesion = await t.entrar();
    assert.equal((await sesion.get('/api/mi-perfil')).status, 200);
    await ctx.pool.query("UPDATE usuarios SET estado = 'Inactivo' WHERE id = ?", [t.id]);
    assert.equal((await sesion.get('/api/mi-perfil')).status, 401);
    await ctx.pool.query("UPDATE usuarios SET estado = 'Activo' WHERE id = ?", [t.id]);
    assert.equal((await sesion.get('/api/mi-perfil')).status, 401, 'la sesión cerrada no revive al reactivarlo');
  });

  it('si otra persona le cambia la contraseña (recuperación o Admin), su sesión se cierra', async () => {
    const t = await trabajador();
    const sesion = await t.entrar();
    await ctx.pool.query('UPDATE usuarios SET password_hash = ? WHERE id = ?', [await require('bcryptjs').hash('Otra12345', 10), t.id]);
    assert.equal((await sesion.get('/api/mi-perfil')).status, 401);
  });

  it('al cambiar su propia contraseña sigue conectado, pero sus otras sesiones se cierran', async () => {
    const t = await trabajador();
    const aqui = await t.entrar(), otra = await t.entrar();
    const r = await aqui.put('/api/mi-perfil/clave', { actual: t.password, nueva: 'Nueva12345' });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal(r.datos.sello, undefined, 'el sello no sale al navegador');
    assert.equal((await aqui.get('/api/mi-perfil')).status, 200);
    assert.equal((await otra.get('/api/mi-perfil')).status, 401);
  });

  it('si el Admin le cambia el perfil, sus permisos cambian sin volver a entrar', async () => {
    const t = await trabajador('Admin');
    const sesion = await t.entrar();
    assert.equal((await sesion.get('/api/equipos')).status, 200);
    await ctx.pool.query("UPDATE usuarios SET perfil = 'Recepcionista' WHERE id = ?", [t.id]);
    assert.equal((await sesion.get('/api/equipos')).status, 403);
  });

  it('tras 10 logins fallidos desde la misma IP, bloquea temporalmente (429)', async () => {
    const atacante = ctx.cliente();
    let ultimo;
    for (let i = 0; i < 11; i++) ultimo = await atacante.post('/api/login', { correo: `x${i}@girlfit.test`, password: 'mal' });
    assert.equal(ultimo.status, 429);
  });
});
