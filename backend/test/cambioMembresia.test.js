// Cambio de membresía: una clienta con una membresía vigente la pasa a otra (ej. 2 meses → 6 meses). No se crea
// otra fila, vence contando desde el día del cambio, la nueva se cobra aparte y el historial muestra "de → a".
// Si se anula el pago del cambio, la membresía vuelve a como estaba (no se cancela).
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
// Número de operación del comprobante de Yape/Plin (obligatorio en recepción y distinto en cada pago)
const op = () => String(Math.floor(1e7 + Math.random() * 9e7));
const { iniciar } = require('./helpers/entorno');
const { fechaLocal, sumarDias } = require('../src/utils/constantes');

let ctx, admin, corto, largo;
const hoy = () => fechaLocal();
const filas = async (clienteId) => (await ctx.pool.query(
  "SELECT id, tipo, catalogo_id, estado, DATE_FORMAT(fecha_inicio, '%Y-%m-%d') inicio, DATE_FORMAT(fecha_vencimiento, '%Y-%m-%d') vence FROM clientes_membresias WHERE cliente_id = ?",
  [clienteId]))[0];

// Clienta con una membresía "corto" que empezó hace 10 días
async function conMembresia() {
  const c = await ctx.crearClienta();
  const r = await admin.post('/api/membresias/renovar', { cliente_id: c.id, plan_id: corto.id, metodo_pago: 'Efectivo' });
  assert.equal(r.status, 201, JSON.stringify(r.datos));
  await ctx.pool.query('UPDATE clientes_membresias SET fecha_inicio = ?, fecha_vencimiento = ? WHERE id = ?',
    [sumarDias(hoy(), -10), sumarDias(hoy(), corto.duracion_dias - 10), r.datos.membresia_id]);
  return { c, membresiaId: r.datos.membresia_id };
}

before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  const [planes] = await ctx.pool.query("SELECT id, nombre, precio, duracion_dias FROM membresias WHERE estado = 'Activo' ORDER BY duracion_dias");
  corto = planes[0];
  largo = planes[planes.length - 1];
  assert.notEqual(corto.id, largo.id, 'hacen falta 2 membresías en el catálogo');
});
after(() => ctx.cerrar());

describe('Cambio de membresía', () => {
  it('la misma membresía pasa a la nueva, vence desde hoy y se cobra aparte', async () => {
    const { c, membresiaId } = await conMembresia();
    const vista = await admin.get(`/api/membresias/${membresiaId}/cambiar/previsualizar?plan_id=${largo.id}`);
    assert.equal(vista.status, 200, JSON.stringify(vista.datos));
    assert.equal(vista.datos.vencimiento, sumarDias(hoy(), largo.duracion_dias));
    assert.equal(vista.datos.anterior.tipo, corto.nombre);
    assert.equal(vista.datos.anterior.diasRestantes, corto.duracion_dias - 10);

    const r = await admin.post(`/api/membresias/${membresiaId}/cambiar`, { plan_id: largo.id, metodo_pago: 'Yape', operacion: op() });
    assert.equal(r.status, 201, JSON.stringify(r.datos));

    const ms = await filas(c.id);
    assert.equal(ms.length, 1, 'no se crea otra membresía');
    assert.equal(ms[0].tipo, largo.nombre);
    assert.equal(ms[0].catalogo_id, largo.id);
    assert.equal(ms[0].inicio, sumarDias(hoy(), -10), 'conserva desde cuándo es socia');
    assert.equal(ms[0].vence, sumarDias(hoy(), largo.duracion_dias), 'vence contando desde el día del cambio');

    const [pagos] = await ctx.pool.query("SELECT monto, concepto FROM pagos WHERE cliente_id = ? AND estado = 'Pagado' ORDER BY id", [c.id]);
    assert.equal(pagos.length, 2, 'la membresía nueva es un pago aparte');
    assert.match(pagos[1].concepto, /Cambio de membresía/);
    assert.equal(Number(pagos[1].monto), Number(largo.precio));

    // El historial de regreso muestra el cambio: simulamos que no venía hace tiempo
    await ctx.pool.query("INSERT INTO asistencias (cliente_id, estado, fecha_hora) VALUES (?, 'Ingreso Exitoso', ?)", [c.id, sumarDias(hoy(), -400) + ' 10:00:00']);
    await ctx.pool.query("INSERT INTO clientes_membresias (cliente_id, tipo, precio, fecha_inicio, fecha_vencimiento, estado) VALUES (?, 'Vieja', 0, ?, ?, 'Vencida')",
      [c.id, sumarDias(hoy(), -430), sumarDias(hoy(), -401)]);
    const h = await require('../src/services/historialRegresoService').obtener(c.id);
    const m = h && h.membresias.find(x => x.tipo === largo.nombre);
    assert.ok(m, JSON.stringify(h));
    assert.deepEqual(m.cambios.map(x => [x.de, x.a]), [[corto.nombre, largo.nombre]]);
  });

  it('si se anula el pago del cambio, la membresía vuelve a la anterior y sigue activa', async () => {
    const { c, membresiaId } = await conMembresia();
    const antes = (await filas(c.id))[0];
    const r = await admin.post(`/api/membresias/${membresiaId}/cambiar`, { plan_id: largo.id, metodo_pago: 'Efectivo' });
    assert.equal(r.status, 201, JSON.stringify(r.datos));
    const a = await admin.post(`/api/pagos/${r.datos.pago_id}/anular`, { pin: require('./helpers/pin')(), motivo: 'Se equivocó de membresía' });
    assert.equal(a.status, 200, JSON.stringify(a.datos));
    assert.equal(a.datos.cambioDeshecho.vuelveA, corto.nombre);
    assert.equal(a.datos.membresiaCancelada, null, 'no se cancela');
    const ahora = (await filas(c.id))[0];
    assert.deepEqual([ahora.tipo, ahora.vence, ahora.estado], [antes.tipo, antes.vence, 'Activa']);
    const [[cambio]] = await ctx.pool.query('SELECT estado FROM cambios_membresia WHERE membresia_id = ?', [membresiaId]);
    assert.equal(cambio.estado, 'Anulado');
  });

  it('no deja crear a mano otra membresía encima de una activa', async () => {
    const { c } = await conMembresia();
    const r = await admin.post('/api/membresias', { cliente_id: c.id, tipo: largo.nombre, precio: 1, fecha_inicio: hoy(), fecha_vencimiento: sumarDias(hoy(), 30) });
    assert.equal(r.status, 400, JSON.stringify(r.datos));
    assert.match(r.datos.error, /Cambiar membresía/);
    assert.equal((await filas(c.id)).length, 1);
  });

  it('no deja cambiar a la misma, ni una vencida, ni una congelada', async () => {
    const { membresiaId } = await conMembresia();
    let r = await admin.post(`/api/membresias/${membresiaId}/cambiar`, { plan_id: corto.id, metodo_pago: 'Efectivo' });
    assert.equal(r.status, 400);
    assert.match(r.datos.error, /distinta/);

    await ctx.pool.query("INSERT INTO congelamientos (membresia_id, desde, hasta, dias, motivo) VALUES (?, ?, ?, 5, 'Viaje')", [membresiaId, hoy(), sumarDias(hoy(), 4)]);
    r = await admin.post(`/api/membresias/${membresiaId}/cambiar`, { plan_id: largo.id, metodo_pago: 'Efectivo' });
    assert.equal(r.status, 400);
    assert.match(r.datos.error, /congelada/);

    const otra = await conMembresia();
    await ctx.pool.query('UPDATE clientes_membresias SET fecha_vencimiento = ? WHERE id = ?', [sumarDias(hoy(), -1), otra.membresiaId]);
    r = await admin.post(`/api/membresias/${otra.membresiaId}/cambiar`, { plan_id: largo.id, metodo_pago: 'Efectivo' });
    assert.equal(r.status, 400);
    assert.match(r.datos.error, /vigente/);
    const [[{ n }]] = await ctx.pool.query("SELECT COUNT(*) n FROM pagos WHERE cliente_id = ? AND concepto LIKE 'Cambio%'", [otra.c.id]);
    assert.equal(n, 0, 'sin cambio no hay cobro');
  });
});
