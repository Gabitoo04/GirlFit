// Centro de notificaciones del panel: avisos por permiso, leídos por persona, sin repetir y en cada evento
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx, admin, recepcion, notif;
const marca = `prueba-${Date.now()}`;
before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  recepcion = await ctx.cliente().login('recepcion');
  notif = require('../src/services/notificacionesService');
});
after(async () => {
  await ctx.pool.query("UPDATE notificaciones SET eliminado_en = NOW() WHERE clave LIKE ?", [`%${marca}%`]);
  await ctx.cerrar();
});

const lista = async (quien) => (await quien.get('/api/notificaciones')).datos;

describe('Centro de notificaciones', () => {
  it('solo con sesión', async () => {
    assert.equal((await ctx.cliente().get('/api/notificaciones')).status, 401);
  });

  it('cada persona ve solo los avisos de sus módulos (el Admin, todos) y no se repiten', async () => {
    const idUsuarios = await notif.crear({ tipo: 'stock', titulo: `Solo para Usuarios ${marca}`, opcion: 'usuarios', clave: `a:${marca}` });
    const idGeneral = await notif.crear({ tipo: 'stock', titulo: `Para todos ${marca}`, clave: `b:${marca}` });
    assert.ok(idUsuarios && idGeneral);
    assert.equal(await notif.crear({ tipo: 'stock', titulo: 'repetido', clave: `a:${marca}` }), null, 'misma clave: no se repite');

    const deAdmin = await lista(admin);
    assert.ok(deAdmin.notificaciones.some(n => n.id === idUsuarios) && deAdmin.notificaciones.some(n => n.id === idGeneral));
    const deRecepcion = await lista(recepcion);
    assert.ok(!deRecepcion.notificaciones.some(n => n.id === idUsuarios), 'sin el módulo Usuarios no lo ve');
    assert.ok(deRecepcion.notificaciones.some(n => n.id === idGeneral));
  });

  it('leído es por persona; "marcar todas" deja el contador en cero', async () => {
    const id = await notif.crear({ tipo: 'reclamo', titulo: `Leer ${marca}`, clave: `c:${marca}` });
    const antes = await lista(admin);
    assert.equal(antes.notificaciones.find(n => n.id === id).leida, false);
    const r = await admin.post(`/api/notificaciones/${id}/leida`);
    assert.equal(r.status, 200);
    assert.equal(r.datos.notificaciones.find(n => n.id === id).leida, true);
    assert.equal(r.datos.no_leidas, antes.no_leidas - 1);
    assert.equal((await lista(recepcion)).notificaciones.find(n => n.id === id).leida, false, 'para otra persona sigue sin leer');
    const todas = await recepcion.post('/api/notificaciones/leidas');
    assert.equal(todas.datos.no_leidas, 0);
  });

  it('venta web: inscripción, renovación o pedido con el nombre y el monto', async () => {
    const c = await ctx.crearClienta();
    const [p] = await ctx.pool.query("INSERT INTO pagos (cliente_id, concepto, monto, metodo_pago, canal, estado) VALUES (?, 'Renovación - Plan', 120, 'Tarjeta', 'En línea', 'Pagado')", [c.id]);
    const id = await notif.ventaWeb('renovacion', p.insertId, 'Membresía mensual');
    const n = (await lista(admin)).notificaciones.find(x => x.id === id);
    assert.match(n.titulo, /^Clienta Prueba\S* renovó su membresía$/);
    assert.equal(n.detalle, 'Renovación web · S/ 120.00 · Membresía mensual');
    // Inscripción: primer nombre y primer apellido, con mayúscula inicial
    await ctx.pool.query("UPDATE clientes SET nombres = 'GABRIEL ALEJANDRO', apellidos = 'ROQUE RIVERA' WHERE id = ?", [c.id]);
    const [p2] = await ctx.pool.query("INSERT INTO pagos (cliente_id, concepto, monto, metodo_pago, canal, estado) VALUES (?, 'Inscripción - Plan', 99, 'Yape', 'En línea', 'Pagado')", [c.id]);
    const idIns = await notif.ventaWeb('inscripcion', p2.insertId, 'Membresía mensual');
    const i = (await lista(admin)).notificaciones.find(x => x.id === idIns);
    assert.equal(i.titulo, '🎉 Gabriel Roque se unió a GIRL FIT');
    assert.equal(i.detalle, 'Inscripción web · S/ 99.00 · Membresía mensual');
    assert.equal(n.enlace, '/pagos');
    assert.equal(await notif.ventaWeb('renovacion', p.insertId), null, 'el mismo pago no avisa dos veces');
  });

  it('stock bajo: al revisar el stock aparece el aviso del producto', async () => {
    const [r] = await ctx.pool.query("INSERT INTO productos (nombre, precio, stock, stock_minimo, estado) VALUES (?, 10, 1, 5, 'Activo')", [`Producto ${marca}`]);
    try {
      await require('../src/services/stockService').revisar();
      const n = (await lista(admin)).notificaciones.find(x => x.titulo === `Stock bajo: Producto ${marca}`);
      assert.ok(n, 'aviso de stock bajo');
      assert.equal(n.detalle, 'Quedan 1 (mínimo 5)');
      assert.equal(n.enlace, '/productos');
    } finally {
      await ctx.pool.query("UPDATE productos SET estado = 'Eliminado' WHERE id = ?", [r.insertId]);
      await ctx.pool.query("UPDATE notificaciones SET eliminado_en = NOW() WHERE clave LIKE ?", [`stock:${r.insertId}:%`]);
    }
  });

  it('membresías por vencer (hoy o mañana) y reclamo nuevo con su plazo', async () => {
    await ctx.crearClienta({ conMembresia: true, dias: 0 }); // vence hoy
    const id = await notif.porVencer(marca);
    const v = (await lista(admin)).notificaciones.find(x => x.id === id);
    assert.match(v.titulo, /Membresías por vencer: \d+ vencen? hoy/);
    assert.equal(v.enlace, '/reportes?lista=vencer');

    const rid = await notif.reclamoNuevo({ id: `x-${marca}`, codigo: 'LR-2026-000099', tipo: 'Queja', nombre: 'Ana Ríos', fecha_limite: '2026-11-07' });
    const rec = (await lista(admin)).notificaciones.find(x => x.id === rid);
    assert.equal(rec.titulo, 'Nueva queja LR-2026-000099: Ana Ríos');
    assert.equal(rec.detalle, 'Responder hasta el 07/11/2026');
  });

  it('un aviso eliminado (borrado lógico) ya no aparece', async () => {
    const id = await notif.crear({ tipo: 'stock', titulo: `Borrar ${marca}`, clave: `d:${marca}` });
    await ctx.pool.query('UPDATE notificaciones SET eliminado_en = NOW() WHERE id = ?', [id]);
    assert.ok(!(await lista(admin)).notificaciones.some(n => n.id === id));
  });
});
