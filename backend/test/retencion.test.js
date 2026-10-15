// Reportes de retención: tasa de renovación, clientas nuevas y quiénes no renovaron.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx, admin;
before(async () => { ctx = await iniciar(); admin = await ctx.cliente().login('admin'); });
after(() => ctx.cerrar());

// Membresía con fechas relativas a hoy (días: negativos = pasado)
async function membresia(clienteId, inicio, fin, estado = 'Activa') {
  await ctx.pool.query(
    `INSERT INTO clientes_membresias (cliente_id, tipo, precio, fecha_inicio, fecha_vencimiento, estado)
     VALUES (?, 'Membresía mensual', 100, CURDATE() + INTERVAL ? DAY, CURDATE() + INTERVAL ? DAY, ?)`, [clienteId, inicio, fin, estado]);
}

describe('Reportes de retención', () => {
  it('cuenta quién renovó (hasta 15 días después de vencer) y quién no, y las lista para llamarlas', async () => {
    const antes = (await admin.get('/api/reportes/retencion?meses=6')).datos.resumen;
    const renovo = await ctx.crearClienta();
    await membresia(renovo.id, -50, -20, 'Vencida');
    await membresia(renovo.id, -10, 20);              // renovó 10 días después de vencer
    const tarde = await ctx.crearClienta();
    await membresia(tarde.id, -60, -30, 'Vencida');   // volvió 25 días después: no cuenta como renovación
    await membresia(tarde.id, -5, 25);
    const seFue = await ctx.crearClienta();
    await membresia(seFue.id, -40, -12, 'Vencida');   // no volvió

    const r = await admin.get('/api/reportes/retencion?meses=6');
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const d = r.datos.resumen;
    assert.equal(d.vencieron - antes.vencieron, 3);
    assert.equal(d.renovaron - antes.renovaron, 1);
    assert.equal(d.nuevas - antes.nuevas, 3, 'tres clientas con su primera membresía en el periodo');
    assert.equal(r.datos.porMes.length, 6);

    const lista = (await admin.get('/api/reportes/no-renovaron?dias=60')).datos.filas;
    assert.ok(lista.some(f => f.cliente_id === seFue.id && f.dias === 12), 'la que se fue aparece para llamarla');
    assert.ok(!lista.some(f => f.cliente_id === renovo.id || f.cliente_id === tarde.id), 'las que tienen membresía vigente no');
  });

  it('se exporta a Excel y requiere permiso', async () => {
    const csv = await admin.crudo('/api/reportes/no-renovaron/exportar?dias=60');
    assert.equal(csv.status, 200);
    assert.match(await csv.text(), /Clienta.*Venció/);
    const ret = await admin.crudo('/api/reportes/retencion/exportar?meses=3');
    assert.match(await ret.text(), /Tasa de renovación/);
    assert.equal((await ctx.cliente().get('/api/reportes/retencion')).status, 401);
  });
});
