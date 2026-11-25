// Clientes → ficha → Historial: todas las membresías de la clienta (con lo pagado por cada una) y todos sus pagos,
// del más reciente al más antiguo. El pago en partes muestra cada método y los anulados no suman.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx, admin;
before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
});
after(async () => { await ctx.cerrar(); });

describe('Historial de la clienta', () => {
  it('lista sus membresías y pagos, con el detalle del pago en partes y el resumen', async () => {
    const c = await ctx.crearClienta({});
    const q = (sql, p) => ctx.pool.query(sql, p);
    const [m1] = await q("INSERT INTO clientes_membresias (cliente_id, tipo, precio, fecha_inicio, fecha_vencimiento, estado) VALUES (?, 'Membresía mensual', 100, CURDATE() - INTERVAL 60 DAY, CURDATE() - INTERVAL 30 DAY, 'Activa')", [c.id]);
    const [m2] = await q("INSERT INTO clientes_membresias (cliente_id, tipo, precio, fecha_inicio, fecha_vencimiento, estado) VALUES (?, 'Membresía por 2 meses', 180, CURDATE(), CURDATE() + INTERVAL 60 DAY, 'Activa')", [c.id]);
    await q("INSERT INTO pagos (cliente_id, membresia_id, monto, concepto, metodo_pago, estado, fecha_pago) VALUES (?, ?, 100, 'Inscripcion - Membresía mensual', 'Efectivo', 'Pagado', NOW() - INTERVAL 60 DAY)", [c.id, m1.insertId]);
    const [mixto] = await q("INSERT INTO pagos (cliente_id, membresia_id, monto, concepto, metodo_pago, estado) VALUES (?, ?, 180, 'Renovación - Membresía por 2 meses', 'Mixto', 'Pagado')", [c.id, m2.insertId]);
    await q("INSERT INTO pagos_partes (pago_id, metodo_pago, monto) VALUES (?, 'Yape', 80), (?, 'Efectivo', 100)", [mixto.insertId, mixto.insertId]);
    await q("INSERT INTO pagos (cliente_id, monto, concepto, metodo_pago, estado, anulado_motivo) VALUES (?, 50, 'Compra Tienda', 'Efectivo', 'Cancelado', 'Se equivocó de producto')", [c.id]);

    const r = await admin.get(`/api/clientes/${c.id}/historial`);
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const { membresias, pagos, resumen } = r.datos;
    assert.deepEqual(membresias.map(m => [m.tipo, m.estado, m.pagado]), [['Membresía por 2 meses', 'Activa', 180], ['Membresía mensual', 'Vencida', 100]]);
    assert.equal(pagos.length, 3);
    assert.equal(pagos[pagos.length - 1].monto, 100, 'el más antiguo al final');
    const enPartes = pagos.find(p => p.id === mixto.insertId);
    assert.match(enPartes.metodo_detalle, /Yape S\/ 80\.00 \+ Efectivo S\/ 100\.00/);
    assert.equal(enPartes.tipo, 'Membresía');
    assert.equal(pagos.find(p => p.estado === 'Cancelado').anulado_motivo, 'Se equivocó de producto');
    assert.deepEqual([resumen.pagado, resumen.en_membresias, resumen.en_tienda, resumen.membresias], [280, 280, 0, 2], 'el pago anulado no suma');
    assert.equal(pagos.find(p => p.estado === 'Cancelado').tipo, 'Tienda');

    // Clienta sin nada: listas vacías
    const nueva = await ctx.crearClienta({});
    const v = await admin.get(`/api/clientes/${nueva.id}/historial`);
    assert.deepEqual([v.datos.membresias.length, v.datos.pagos.length, v.datos.resumen.pagado], [0, 0, 0]);
    // Sin sesión no se ve
    assert.equal((await ctx.cliente().get(`/api/clientes/${c.id}/historial`)).status, 401);
    // Clienta que no existe
    assert.equal((await admin.get('/api/clientes/99999999/historial')).status, 404);
  });
});
