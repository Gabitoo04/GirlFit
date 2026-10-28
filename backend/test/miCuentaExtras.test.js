// Mi cuenta: beneficios de la membresía, váucher en PDF de cada pago, sesión para la barra de la web y rutina con
// fecha límite.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx, admin;
before(async () => { ctx = await iniciar(); admin = await ctx.cliente().login('admin'); });
after(() => ctx.cerrar());

async function socia({ conMembresia = true } = {}) {
  const c = await ctx.crearClienta({ conMembresia });
  await ctx.pool.query('UPDATE clientes SET correo = ? WHERE id = ?', [`socia.${c.dni}@prueba.com`, c.id]);
  const web = ctx.cliente();
  await ctx.entrarMiCuenta(web, c.dni);
  return { ...c, web };
}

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

describe('Sesión de Mi cuenta en la barra de la web', () => {
  it('da el nombre de quien ingresó; sin sesión responde 401', async () => {
    const s = await socia();
    const r = await s.web.get('/api/publico/mi-cuenta/sesion');
    assert.equal(r.status, 200);
    assert.equal(r.datos.id, s.id);
    assert.match(r.datos.nombre, new RegExp(s.dni));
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
