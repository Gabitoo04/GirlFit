// Elegir entrenadora desde Mi cuenta (aviso a la entrenadora y respuesta desde el panel), beneficios de la
// membresía y váucher en PDF de cada pago.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { iniciar } = require('./helpers/entorno');
const emailService = require('../src/services/emailService');

let ctx;
before(async () => { ctx = await iniciar(); });
after(() => ctx.cerrar());

const OPCIONES = { objetivo: 'Tonificar', horario: 'Cualquier horario' };

async function socia({ conMembresia = true } = {}) {
  const c = await ctx.crearClienta({ conMembresia });
  await ctx.pool.query('UPDATE clientes SET correo = ? WHERE id = ?', [`socia.${c.dni}@prueba.com`, c.id]);
  const web = ctx.cliente();
  await ctx.entrarMiCuenta(web, c.dni);
  return { ...c, web };
}

// Entrenadora con su propia cuenta del sistema (perfil Entrenadora) para recibir las solicitudes
async function entrenadoraConCuenta() {
  const n = Date.now() + Math.floor(Math.random() * 1000);
  const correo = `entrenadora.${n}@girlfit.test`;
  const [u] = await ctx.pool.query(
    "INSERT INTO usuarios (nombre, correo, password_hash, perfil, estado) VALUES (?, ?, ?, 'Entrenadora', 'Activo')",
    [`Entrenadora ${n}`, correo, await bcrypt.hash('Entrena123', 4)]);
  const [e] = await ctx.pool.query(
    "INSERT INTO entrenadoras (nombre, especialidad, usuario_id, estado) VALUES (?, 'Fuerza', ?, 'Activo')", [`Coach ${n}`, u.insertId]);
  const panel = ctx.cliente();
  const r = await panel.post('/api/login', { correo, password: 'Entrena123' });
  assert.equal(r.status, 200, JSON.stringify(r.datos));
  return { id: e.insertId, usuarioId: u.insertId, correo, panel };
}

async function entrenadoraSinCuenta() {
  const [e] = await ctx.pool.query("INSERT INTO entrenadoras (nombre, especialidad, estado) VALUES ('Coach Sin Cuenta', 'Yoga', 'Activo')");
  return e.insertId;
}

describe('Elegir entrenadora desde la web', () => {
  it('la solicitud le llega a la entrenadora (campana y correo); solo ella y el Admin ven el aviso', async () => {
    const s = await socia();
    const e = await entrenadoraConCuenta();
    const antes = (emailService.enviados || []).length;
    const r = await s.web.post('/api/publico/mi-cuenta/entrenadora', { cliente_id: s.id, entrenadora_id: e.id, ...OPCIONES, mensaje: 'Quiero empezar el lunes' });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal(r.datos.con_aviso, true);

    const campana = await e.panel.get('/api/notificaciones');
    assert.ok(campana.datos.notificaciones.some(n => n.tipo === 'entrenadora' && /quiere entrenar contigo/.test(n.titulo)), 'la entrenadora ve el aviso');
    const admin = await ctx.cliente().login('admin');
    assert.ok((await admin.get('/api/notificaciones')).datos.notificaciones.some(n => n.tipo === 'entrenadora'), 'el Admin también');
    const otra = await entrenadoraConCuenta();
    assert.ok(!(await otra.panel.get('/api/notificaciones')).datos.notificaciones.some(n => /quiere entrenar contigo/.test(n.titulo) && n.detalle.includes('Tonificar') && campana.datos.notificaciones.some(m => m.id === n.id)),
      'otra entrenadora no ve el aviso ajeno');

    await new Promise(ok => setTimeout(ok, 50)); // el correo sale en segundo plano
    assert.ok((emailService.enviados || []).slice(antes).some(m => m.to === e.correo), 'correo a la entrenadora');

    const resumen = await s.web.get('/api/publico/mi-cuenta');
    assert.equal(resumen.datos.solicitudes_entrenadora[0].estado, 'Pendiente');
  });

  it('una sola solicitud pendiente a la vez; sin membresía vigente no puede elegir', async () => {
    const s = await socia();
    const e = await entrenadoraSinCuenta();
    assert.equal((await s.web.post('/api/publico/mi-cuenta/entrenadora', { cliente_id: s.id, entrenadora_id: e, ...OPCIONES })).status, 200);
    const otra = await s.web.post('/api/publico/mi-cuenta/entrenadora', { cliente_id: s.id, entrenadora_id: e, ...OPCIONES });
    assert.equal(otra.status, 409);
    assert.match(otra.datos.error, /Espera su respuesta o cancélala/);
    assert.equal((await s.web.post('/api/publico/mi-cuenta/entrenadora', { cliente_id: s.id, entrenadora_id: e, objetivo: 'Otra cosa', horario: 'Cualquier horario' })).status, 400);

    const sin = await socia({ conMembresia: false });
    const r = await sin.web.post('/api/publico/mi-cuenta/entrenadora', { cliente_id: sin.id, entrenadora_id: e, ...OPCIONES });
    assert.equal(r.status, 409);
    assert.match(r.datos.error, /membresía vigente/);
    assert.equal((await ctx.cliente().post('/api/publico/mi-cuenta/entrenadora', { entrenadora_id: e, ...OPCIONES })).status, 401, 'sin ingresar');
  });

  it('la clienta cancela su solicitud pendiente (no se borra: queda Cancelada)', async () => {
    const s = await socia();
    const e = await entrenadoraSinCuenta();
    const { datos } = await s.web.post('/api/publico/mi-cuenta/entrenadora', { cliente_id: s.id, entrenadora_id: e, ...OPCIONES });
    assert.equal((await s.web.post(`/api/publico/mi-cuenta/entrenadora/${datos.id}/cancelar`, { cliente_id: s.id })).status, 200);
    const [[fila]] = await ctx.pool.query('SELECT estado FROM solicitudes_entrenadora WHERE id = ?', [datos.id]);
    assert.equal(fila.estado, 'Cancelada');
    assert.equal((await s.web.post(`/api/publico/mi-cuenta/entrenadora/${datos.id}/cancelar`, { cliente_id: s.id })).status, 404);
  });

  it('la entrenadora ve solo sus solicitudes y responde; al aceptar otra, la anterior queda Finalizada', async () => {
    const s = await socia();
    const e1 = await entrenadoraConCuenta();
    const e2 = await entrenadoraConCuenta();
    const a = await s.web.post('/api/publico/mi-cuenta/entrenadora', { cliente_id: s.id, entrenadora_id: e1.id, ...OPCIONES });

    const lista2 = await e2.panel.get('/api/solicitudes');
    assert.equal(lista2.datos.solo_mias, true);
    assert.ok(!lista2.datos.solicitudes.some(x => x.id === a.datos.id), 'no ve las de otra');
    assert.equal((await e2.panel.put(`/api/solicitudes/${a.datos.id}`, { estado: 'Aceptada' })).status, 403);

    const lista1 = await e1.panel.get('/api/solicitudes?estado=Pendiente');
    assert.ok(lista1.datos.solicitudes.some(x => x.id === a.datos.id && x.cliente.includes(s.dni)));
    assert.equal((await e1.panel.put(`/api/solicitudes/${a.datos.id}`, { estado: 'Quizás' })).status, 400);
    assert.equal((await e1.panel.put(`/api/solicitudes/${a.datos.id}`, { estado: 'Aceptada', respuesta: 'Te espero el lunes' })).status, 200);
    assert.equal((await e1.panel.put(`/api/solicitudes/${a.datos.id}`, { estado: 'Rechazada' })).status, 409, 'ya respondida');

    const ya = await s.web.post('/api/publico/mi-cuenta/entrenadora', { cliente_id: s.id, entrenadora_id: e1.id, ...OPCIONES });
    assert.equal(ya.status, 409, 'ya entrena con ella');

    const b = await s.web.post('/api/publico/mi-cuenta/entrenadora', { cliente_id: s.id, entrenadora_id: e2.id, ...OPCIONES });
    assert.equal((await e2.panel.put(`/api/solicitudes/${b.datos.id}`, { estado: 'Aceptada' })).status, 200);
    const [filas] = await ctx.pool.query('SELECT id, estado FROM solicitudes_entrenadora WHERE cliente_id = ? ORDER BY id', [s.id]);
    assert.deepEqual(filas.map(f => f.estado), ['Finalizada', 'Aceptada']);

    const recepcion = await ctx.cliente().login('recepcion');
    assert.equal((await recepcion.get('/api/solicitudes')).status, 403, 'sin el permiso Solicitudes');
  });

  it('la web pública no muestra la cuenta ligada de la entrenadora', async () => {
    const e = await entrenadoraConCuenta();
    const lista = await ctx.cliente().get('/api/publico/entrenadoras');
    const publica = lista.datos.find(x => x.id === e.id);
    assert.ok(publica);
    assert.equal(publica.usuario_id, undefined);
    assert.equal(publica.usuario, undefined);
  });
});

describe('Beneficios de la membresía en Mi cuenta', () => {
  it('muestra los beneficios de la membresía que tiene', async () => {
    const s = await socia();
    const r = await s.web.get('/api/publico/mi-cuenta');
    assert.ok(Array.isArray(r.datos.membresia.beneficios));
    assert.ok(r.datos.membresia.beneficios.includes('Acceso libre todos los días'), JSON.stringify(r.datos.membresia.beneficios));
  });
});

describe('Historial de pagos y váucher', () => {
  async function pago(clienteId, estado = 'Pagado') {
    const [r] = await ctx.pool.query(
      "INSERT INTO pagos (cliente_id, concepto, monto, metodo_pago, estado, comprobante) VALUES (?, 'Membresía mensual', 100, 'Yape', ?, NULL)", [clienteId, estado]);
    await ctx.pool.query('UPDATE pagos SET comprobante = ? WHERE id = ?', ['NV-' + String(r.insertId).padStart(6, '0'), r.insertId]);
    return r.insertId;
  }

  it('lista sus pagos de 10 en 10 y descarga el váucher en PDF; nunca el de otra clienta', async () => {
    const s = await socia();
    const ids = [];
    for (let i = 0; i < 12; i++) ids.push(await pago(s.id));
    const p1 = await s.web.get('/api/publico/mi-cuenta/pagos');
    assert.equal(p1.datos.total, 12);
    assert.equal(p1.datos.pagos.length, 10);
    assert.equal(p1.datos.paginas, 2);
    assert.equal((await s.web.get('/api/publico/mi-cuenta/pagos?pagina=2')).datos.pagos.length, 2);

    const pdf = await s.web.crudo(`/api/publico/mi-cuenta/pagos/${ids[0]}/voucher`);
    assert.equal(pdf.status, 200);
    assert.equal(pdf.headers.get('content-type'), 'application/pdf');
    assert.match(pdf.headers.get('content-disposition'), /attachment; filename="voucher-NV-\d+\.pdf"/);
    assert.equal((await pdf.arrayBuffer()).byteLength > 1000, true);

    const otra = await socia();
    assert.equal((await otra.web.crudo(`/api/publico/mi-cuenta/pagos/${ids[0]}/voucher`)).status, 404, 'pago ajeno');
    assert.equal((await ctx.cliente().crudo(`/api/publico/mi-cuenta/pagos/${ids[0]}/voucher`)).status, 401, 'sin ingresar');
  });

  it('un pago pendiente aún no tiene váucher', async () => {
    const s = await socia();
    const id = await pago(s.id, 'Pendiente');
    const lista = await s.web.get('/api/publico/mi-cuenta/pagos');
    assert.equal(lista.datos.pagos.find(p => p.id === id).voucher, false);
    assert.equal((await s.web.crudo(`/api/publico/mi-cuenta/pagos/${id}/voucher`)).status, 409);
  });

  it('la app pide un enlace firmado que funciona sin sesión y solo para ese pago', async () => {
    const s = await socia();
    const id = await pago(s.id);
    const otro = await pago(s.id);
    const r = await s.web.post(`/api/publico/mi-cuenta/pagos/${id}/enlace`, { cliente_id: s.id });
    assert.equal(r.status, 200);
    const pdf = await ctx.cliente().crudo(r.datos.url);
    assert.equal(pdf.status, 200);
    assert.equal(pdf.headers.get('content-type'), 'application/pdf');
    assert.equal((await ctx.cliente().crudo(r.datos.url.replace(`/pagos/${id}/`, `/pagos/${otro}/`))).status, 410, 'no sirve para otro pago');
    assert.equal((await ctx.cliente().crudo(r.datos.url.slice(0, -3) + 'abc')).status, 410, 'firma alterada');
  });
});

describe('Entrenadoras según la membresía', () => {
  it('si la entrenadora atiende solo ciertas membresías, otra membresía no puede elegirla', async () => {
    const s = await socia(); // su membresía de prueba no está en el catálogo con catalogo_id: se reconoce por el nombre
    const [[mensual]] = await ctx.pool.query("SELECT id FROM membresias WHERE nombre = 'Membresía mensual'");
    const [[larga]] = await ctx.pool.query("SELECT id, nombre FROM membresias WHERE id <> ? AND estado = 'Activo' ORDER BY duracion_dias DESC LIMIT 1", [mensual.id]);
    const e = await entrenadoraSinCuenta();
    const admin = await ctx.cliente().login('admin');
    const g = await admin.put(`/api/entrenadoras/${e}`, { nombre: 'Coach Sin Cuenta', especialidad: 'Yoga', membresias: [larga.id] });
    assert.equal(g.status, 200, JSON.stringify(g.datos));

    const publica = (await ctx.cliente().get('/api/publico/entrenadoras')).datos.find(x => x.id === e);
    assert.deepEqual(publica.membresias.map(m => m.id), [larga.id]);

    const r = await s.web.post('/api/publico/mi-cuenta/entrenadora', { cliente_id: s.id, entrenadora_id: e, ...OPCIONES });
    assert.equal(r.status, 403);
    assert.ok(r.datos.error.includes(larga.nombre));

    await admin.put(`/api/entrenadoras/${e}`, { nombre: 'Coach Sin Cuenta', especialidad: 'Yoga', membresias: [larga.id, mensual.id] });
    assert.equal((await s.web.post('/api/publico/mi-cuenta/entrenadora', { cliente_id: s.id, entrenadora_id: e, ...OPCIONES })).status, 200);
  });

  it('la sesión liviana da el nombre y la membresía vigente; sin sesión responde 401', async () => {
    const s = await socia();
    const r = await s.web.get('/api/publico/mi-cuenta/sesion');
    assert.equal(r.status, 200);
    assert.equal(r.datos.id, s.id);
    assert.match(r.datos.nombre, new RegExp(s.dni));
    assert.equal(r.datos.cuentas[0].membresias.length, 1);
    assert.equal(r.datos.correo, undefined, 'no expone datos de la cuenta');
    assert.equal((await ctx.cliente().get('/api/publico/mi-cuenta/sesion')).status, 401);
  });
});

describe('Rutina con fecha límite', () => {
  async function rutina() {
    const [r] = await ctx.pool.query("INSERT INTO rutinas (nombre, dias_semana, ejercicios, estado) VALUES ('Rutina vence', 'Lunes', 'Sentadillas', 'Activa')");
    return r.insertId;
  }
  it('por defecto vence en 1 mes; acepta otra duración y rechaza fechas absurdas', async () => {
    const s = await socia();
    const rid = await rutina();
    const admin = await ctx.cliente().login('admin');
    const a = await admin.post('/api/rutinas/asignaciones', { rutina_id: rid, cliente_id: s.id, desde: '2026-11-01' });
    assert.ok([200, 201].includes(a.status), JSON.stringify(a.datos));
    const [[f]] = await ctx.pool.query("SELECT DATE_FORMAT(vence, '%Y-%m-%d') v FROM cliente_rutinas WHERE cliente_id = ? AND estado = 'Activa'", [s.id]);
    assert.equal(f.v, '2026-12-01');
    const b = await admin.post('/api/rutinas/asignaciones', { rutina_id: rid, cliente_id: s.id, desde: '2026-11-01', dias: 14 });
    assert.equal(b.datos.vence, '2026-11-15');
    assert.equal((await admin.post('/api/rutinas/asignaciones', { rutina_id: rid, cliente_id: s.id, desde: '2026-11-01', vence: '2026-10-01' })).status, 400);
    assert.equal((await admin.post('/api/rutinas/asignaciones', { rutina_id: rid, cliente_id: s.id, desde: '2026-11-01', dias: 400 })).status, 400);
  });

  it('Mi cuenta avisa que la rutina venció y la campana pide renovarla', async () => {
    const s = await socia();
    const rid = await rutina();
    await ctx.pool.query("INSERT INTO cliente_rutinas (cliente_id, rutina_id, desde, vence, estado) VALUES (?, ?, CURDATE() - INTERVAL 40 DAY, CURDATE() - INTERVAL 10 DAY, 'Activa')", [s.id, rid]);
    const r = await s.web.get('/api/publico/mi-cuenta');
    assert.equal(r.datos.rutina.vencida, true);
    const notificaciones = require('../src/services/notificacionesService');
    await ctx.pool.query("DELETE FROM notificaciones WHERE clave = 'rutinas:prueba'");
    await notificaciones.rutinasPorRenovar('prueba');
    const [[n]] = await ctx.pool.query("SELECT titulo, opcion FROM notificaciones WHERE clave = 'rutinas:prueba'");
    assert.match(n.titulo, /Rutinas por renovar/);
    assert.equal(n.opcion, 'rutinas');
  });
});
