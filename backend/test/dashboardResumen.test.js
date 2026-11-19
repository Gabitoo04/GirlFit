// Dashboard nuevo: resumen del día con datos reales, hoy frente a ayer a la misma hora.
// Los pagos se insertan con fechas puestas a mano (base de pruebas) y se comparan por diferencia (antes/después).
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx, admin;
const resumen = async () => {
  const r = await admin.get('/api/dashboard/resumen');
  assert.equal(r.status, 200, JSON.stringify(r.datos));
  return r.datos.resumen;
};
const metodo = (r, m) => (r.porMetodo.find(x => x.metodo === m) || { total: 0 }).total;
const redondear = (n) => Math.round(n * 100) / 100;
async function pago(clienteId, monto, fechaSql, { metodo = 'Efectivo', estado = 'Pagado', membresia = null } = {}) {
  const [r] = await ctx.pool.query(`INSERT INTO pagos (cliente_id, membresia_id, concepto, monto, metodo_pago, estado, fecha_pago)
    VALUES (?, ?, 'Prueba dashboard', ?, ?, ?, ${fechaSql})`, [clienteId, membresia, monto, metodo, estado]);
  return r.insertId;
}

before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
});
after(() => ctx.cerrar());

describe('Dashboard: resumen del día', () => {
  it('sin sesión responde 401 y con perfil de recepción entra', async () => {
    assert.equal((await ctx.cliente().get('/api/dashboard/resumen')).status, 401);
    const recepcion = await ctx.cliente().login('recepcion');
    assert.equal((await recepcion.get('/api/dashboard/resumen')).status, 200);
  });

  it('ingresos de hoy y de ayer hasta la misma hora; los anulados y lo de ayer más tarde no cuentan', async (t) => {
    const [[{ hora, minuto }]] = await ctx.pool.query('SELECT HOUR(NOW()) hora, MINUTE(NOW()) minuto');
    if (hora === 0 && minuto < 5) return t.skip('justo después de medianoche "hoy" casi no tiene minutos');
    const c = await ctx.crearClienta();
    const antes = await resumen();
    await pago(c.id, 40.5, 'NOW() - INTERVAL 1 MINUTE');
    await pago(c.id, 999, 'NOW() - INTERVAL 1 MINUTE', { estado: 'Cancelado' });
    await pago(c.id, 30, 'NOW() - INTERVAL 1 DAY - INTERVAL 1 MINUTE');
    if (hora < 23) await pago(c.id, 500, 'NOW() - INTERVAL 1 DAY + INTERVAL 30 MINUTE'); // ayer, pero después de esta hora
    const d = await resumen();
    assert.equal(redondear(d.ingresos.hoy - antes.ingresos.hoy), 40.5);
    assert.equal(redondear(d.ingresos.ayer - antes.ingresos.ayer), 30, 'lo de ayer más tarde no entra en la comparación');

    // Acumulado por hora: de 6 a 22 h, hoy se corta en la hora actual y la última hora con dato suma lo de hoy
    assert.equal(d.porHora.horas[0], 6);
    assert.equal(d.porHora.horas.at(-1), 22);
    assert.equal(d.porHora.hoy.length, 17);
    // El gráfico va de 6 a 22 h: de madrugada (antes de las 6) hoy todavía no tiene puntos
    if (hora < 6) assert.ok(d.porHora.hoy.every(v => v === null), 'antes de las 6 no hay puntos de hoy');
    else {
      const i = Math.min(hora, 22) - 6;
      // Después de las 23 h el gráfico ya terminó (22 h): lo cobrado desde las 23 h no entra en ese último punto
      if (hora >= 23) assert.ok(d.porHora.hoy[i] <= d.ingresos.hoy, 'el último punto no pasa de los ingresos de hoy');
      else assert.equal(d.porHora.hoy[i], d.ingresos.hoy, 'el acumulado de la hora actual = ingresos de hoy');
      if (hora < 22) assert.equal(d.porHora.hoy[i + 1], null, 'las horas que faltan no tienen valor');
    }
    assert.ok(d.porHora.ayer.every(v => typeof v === 'number'));
  });

  it('lo cobrado hoy por método suma cada parte de un pago en partes en su método', async () => {
    const c = await ctx.crearClienta();
    const antes = await resumen();
    const id = await pago(c.id, 100, 'NOW()', { metodo: 'Mixto' });
    await ctx.pool.query("INSERT INTO pagos_partes (pago_id, metodo_pago, monto) VALUES (?, 'Yape', 60), (?, 'Efectivo', 40)", [id, id]);
    await pago(c.id, 25, 'NOW()', { metodo: 'Plin' });
    const d = await resumen();
    assert.equal(redondear(metodo(d, 'Yape') - metodo(antes, 'Yape')), 60);
    assert.equal(redondear(metodo(d, 'Efectivo') - metodo(antes, 'Efectivo')), 40);
    assert.equal(redondear(metodo(d, 'Plin') - metodo(antes, 'Plin')), 25);
    assert.ok(!d.porMetodo.some(m => m.metodo === 'Mixto'), 'Mixto no aparece como método');
  });

  it('membresías activas, asistencias y últimas ventas con su tipo', async () => {
    const antes = await resumen();
    const c = await ctx.crearClienta({ conMembresia: true });
    await ctx.pool.query("INSERT INTO asistencias (cliente_id, estado) VALUES (?, 'Ingreso Exitoso'), (?, 'Denegado por Membresia')", [c.id, c.id]);
    const [[m]] = await ctx.pool.query("SELECT id FROM membresias WHERE estado = 'Activo' LIMIT 1");
    await pago(c.id, 80, 'NOW() + INTERVAL 1 SECOND', { membresia: m.id, metodo: 'Tarjeta' });
    const d = await resumen();
    assert.equal(d.membresiasActivas, antes.membresiasActivas + 1);
    assert.equal(d.asistencias.hoy, antes.asistencias.hoy + 1, 'solo cuentan los ingresos exitosos');
    assert.ok(d.ultimasVentas.length <= 5);
    const v = d.ultimasVentas.find(x => x.monto === 80 && x.metodo === 'Tarjeta');
    assert.ok(v, JSON.stringify(d.ultimasVentas));
    assert.equal(v.tipo, 'membresia');
    assert.match(v.clienta, /Clienta Prueba/);
  });
});
