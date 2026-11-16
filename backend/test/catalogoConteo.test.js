// Catálogo de membresías en el panel: cada una dice cuántas socias la tienen vigente (para la tira de Membresías)
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx, admin;
before(async () => { ctx = await iniciar(); admin = await ctx.cliente().login('admin'); });
after(() => ctx.cerrar());

describe('Catálogo de membresías', () => {
  it('cuenta las socias con esa membresía vigente (no las vencidas ni las anuladas)', async () => {
    const nombre = `Plan conteo ${Date.now()}`;
    const r = await admin.post('/api/catalogo', { nombre, precio: 90, duracion_dias: 30 });
    assert.ok(r.status === 200 || r.status === 201, JSON.stringify(r.datos));
    const antes = (await admin.get('/api/catalogo')).datos.find(p => p.nombre === nombre);
    assert.equal(antes.socias_activas, 0);

    const a = await ctx.crearClienta(), b = await ctx.crearClienta(), c = await ctx.crearClienta();
    const poner = (cli, estado, dias) => ctx.pool.query(
      'INSERT INTO clientes_membresias (cliente_id, tipo, precio, fecha_inicio, fecha_vencimiento, estado) VALUES (?, ?, 90, CURDATE() - INTERVAL 5 DAY, CURDATE() + INTERVAL ? DAY, ?)',
      [cli.id, nombre, dias, estado]);
    await poner(a, 'Activa', 20);
    await poner(b, 'Activa', -1);      // vencida
    await poner(c, 'Cancelada', 20);   // anulada
    const despues = (await admin.get('/api/catalogo')).datos.find(p => p.nombre === nombre);
    assert.equal(despues.socias_activas, 1);
  });
});
