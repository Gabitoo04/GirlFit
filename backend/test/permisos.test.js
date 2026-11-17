// Nadie se da más poder del que tiene: Usuarios no crea Admins, Perfiles no se da módulos ajenos
// y Historial de Ventas solo ve los pagos (crearlos, editarlos o anularlos exige el módulo Pagos).
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { iniciar } = require('./helpers/entorno');

let ctx, admin;
before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
});
after(() => ctx.cerrar());

const unico = () => `${Date.now()}${Math.floor(Math.random() * 1000)}`;
const idsDe = async (rutas) => (await ctx.pool.query('SELECT id FROM opciones WHERE ruta IN (?)', [rutas]))[0].map(o => o.id);

// Perfil propio de la prueba con esos módulos y un trabajador que ya inició sesión con él
async function trabajadorCon(rutas) {
  const nombre = `Perfil ${unico()}`;
  const [p] = await ctx.pool.query("INSERT INTO perfiles (nombre, descripcion, estado) VALUES (?, 'Prueba', 'Activo')", [nombre]);
  for (const id of await idsDe(rutas)) await ctx.pool.query('INSERT INTO perfil_opciones (perfil_id, opcion_id) VALUES (?, ?)', [p.insertId, id]);
  const correo = `permisos${unico()}@girlfit.test`;
  const [u] = await ctx.pool.query("INSERT INTO usuarios (nombre, correo, password_hash, perfil, estado) VALUES ('Permisos Prueba', ?, ?, ?, 'Activo')",
    [correo, await bcrypt.hash('Clave12345', 10), nombre]);
  const sesion = ctx.cliente();
  const l = await sesion.post('/api/login', { correo, password: 'Clave12345' });
  assert.equal(l.status, 200, JSON.stringify(l.datos));
  return { sesion, perfilId: p.insertId, perfil: nombre, usuarioId: u.insertId, correo };
}
const datosUsuario = (extra = {}) => ({ nombre: 'Nuevo Trabajador', correo: `nuevo${unico()}@girlfit.test`, password: 'Clave12345', perfil: 'Recepcionista', estado: 'Activo', ...extra });

describe('Módulo Usuarios sin ser Admin', () => {
  let t;
  before(async () => { t = await trabajadorCon(['usuarios']); });

  it('crea trabajadores, pero no administradores', async () => {
    assert.equal((await t.sesion.post('/api/usuarios', datosUsuario())).status, 201);
    const r = await t.sesion.post('/api/usuarios', datosUsuario({ perfil: 'Admin' }));
    assert.equal(r.status, 403);
    assert.match(r.datos.error, /Solo un administrador/);
  });

  it('no se vuelve Admin ni cambia su propio perfil', async () => {
    const r = await t.sesion.put(`/api/usuarios/${t.usuarioId}`, { nombre: 'Permisos Prueba', correo: t.correo, perfil: 'Admin', estado: 'Activo' });
    assert.equal(r.status, 403);
    const [[u]] = await ctx.pool.query('SELECT perfil FROM usuarios WHERE id = ?', [t.usuarioId]);
    assert.equal(u.perfil, t.perfil);
  });

  it('no edita a un administrador (ni su contraseña)', async () => {
    const [[a]] = await ctx.pool.query("SELECT id, nombre, correo FROM usuarios WHERE perfil = 'Admin' AND estado = 'Activo' LIMIT 1");
    const r = await t.sesion.put(`/api/usuarios/${a.id}`, { nombre: a.nombre, correo: a.correo, perfil: 'Admin', estado: 'Activo', password: 'Tomada12345' });
    assert.equal(r.status, 403);
  });
});

describe('El Admin tampoco cambia su propio perfil ni su estado', () => {
  it('así no deja el sistema sin administrador por error', async () => {
    const yo = (await admin.get('/api/mi-perfil')).datos;
    const [[u]] = await ctx.pool.query('SELECT nombre, correo FROM usuarios WHERE id = ?', [yo.id]);
    assert.equal((await admin.put(`/api/usuarios/${yo.id}`, { nombre: u.nombre, correo: u.correo, perfil: 'Recepcionista', estado: 'Activo' })).status, 403);
    assert.equal((await admin.put(`/api/usuarios/${yo.id}`, { nombre: u.nombre, correo: u.correo, perfil: 'Admin', estado: 'Inactivo' })).status, 403);
    assert.equal((await admin.put(`/api/usuarios/${yo.id}`, { nombre: u.nombre, correo: u.correo, perfil: 'Admin', estado: 'Activo' })).status, 200, 'sus datos sí');
  });
});

describe('Módulo Perfiles sin ser Admin', () => {
  let t;
  before(async () => { t = await trabajadorCon(['perfiles', 'clientes']); });

  it('no se da módulos a su propio perfil', async () => {
    const r = await t.sesion.put(`/api/perfiles/${t.perfilId}`, { nombre: t.perfil, descripcion: 'Prueba', estado: 'Activo', opciones: await idsDe(['perfiles', 'clientes', 'auditoria']) });
    assert.equal(r.status, 403);
    assert.equal((await t.sesion.get('/api/auditoria/actividad')).status, 403, 'sigue sin Auditoría');
  });

  it('no toca el perfil Administrador', async () => {
    const [[p]] = await ctx.pool.query("SELECT id FROM perfiles WHERE nombre = 'Admin'");
    assert.equal((await t.sesion.put(`/api/perfiles/${p.id}`, { nombre: 'Admin', descripcion: 'x', estado: 'Activo', opciones: [] })).status, 403);
  });

  it('solo da módulos que tiene', async () => {
    const ajeno = await t.sesion.post('/api/perfiles', { nombre: `Otro ${unico()}`, descripcion: 'x', estado: 'Activo', opciones: await idsDe(['clientes', 'caja']) });
    assert.equal(ajeno.status, 403);
    assert.match(ajeno.datos.error, /caja/);
    const propio = await t.sesion.post('/api/perfiles', { nombre: `Otro ${unico()}`, descripcion: 'x', estado: 'Activo', opciones: await idsDe(['clientes']) });
    assert.equal(propio.status, 201, JSON.stringify(propio.datos));
  });

  it('el Admin no puede renombrar ni desactivar el perfil Administrador', async () => {
    const [[p]] = await ctx.pool.query("SELECT id, descripcion FROM perfiles WHERE nombre = 'Admin'");
    assert.equal((await admin.put(`/api/perfiles/${p.id}`, { nombre: 'Jefe', descripcion: p.descripcion, estado: 'Activo' })).status, 403);
    assert.equal((await admin.put(`/api/perfiles/${p.id}`, { nombre: 'Admin', descripcion: p.descripcion, estado: 'Inactivo' })).status, 403);
  });
});

describe('Historial de Ventas solo ve los pagos', () => {
  it('ve la lista, pero no crea, edita, anula ni borra', async () => {
    const t = await trabajadorCon(['historial_ventas']);
    const [[pago]] = await ctx.pool.query('SELECT id FROM pagos ORDER BY id DESC LIMIT 1');
    assert.equal((await t.sesion.get('/api/pagos')).status, 200);
    assert.equal((await t.sesion.post('/api/pagos', { cliente_id: 1, concepto: 'x', monto: 10 })).status, 403);
    if (pago) {
      assert.equal((await t.sesion.put(`/api/pagos/${pago.id}`, { monto: 1 })).status, 403);
      assert.equal((await t.sesion.post(`/api/pagos/${pago.id}/anular`, { motivo: 'prueba' })).status, 403);
      assert.equal((await t.sesion.del(`/api/pagos/${pago.id}`)).status, 403);
    }
  });
});

describe('Contacto, Yape, logo, videos y aforo de la web: solo Gestión de Tienda', () => {
  it('con solo Configuración no se cambian (antes sí: podía poner otro número de Yape)', async () => {
    const t = await trabajadorCon(['configuracion']);
    assert.equal((await t.sesion.post('/api/config_web', { yape_numero: '911111111' })).status, 403);
    assert.equal((await t.sesion.put('/api/aforo', { activo: true, maximo: 1, minutos: 15 })).status, 403);
    assert.equal((await t.sesion.post('/api/logos/set_active', { filename: 'x.png' })).status, 403);
    assert.equal((await t.sesion.put('/api/videos_inicio/activos', { archivos: [] })).status, 403);
    assert.equal((await t.sesion.get('/api/empresa')).status, 200, 'los datos de la empresa siguen en Configuración');
  });
  it('con Gestión de Tienda sí', async () => {
    const t = await trabajadorCon(['gestion_tienda']);
    assert.equal((await t.sesion.get('/api/aforo')).status, 200);
    assert.equal((await t.sesion.get('/api/videos_inicio')).status, 200);
  });
});
