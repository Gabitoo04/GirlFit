// PIN de autorización para anular notas de venta (pedido de la dueña, 17/11/2026): lo piden todos los perfiles,
// cambia cada día y solo el Administrador lo ve. Tras 5 intentos fallidos se bloquea 15 minutos.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');
const pinHoy = require('./helpers/pin');
const { pinDe, _fallos } = require('../src/services/pinAnulacionService');

let ctx, admin;
before(async () => { ctx = await iniciar(); admin = await ctx.cliente().login('admin'); });
after(() => ctx.cerrar());

async function cobro() {
  const c = await ctx.crearClienta();
  const p = await admin.post('/api/pagos', { cliente_id: c.id, concepto: 'Prueba PIN', monto: '12.00', metodo_pago: 'Efectivo' });
  assert.ok(p.status < 300, JSON.stringify(p.datos));
  return p.datos.id || (await ctx.pool.query('SELECT id FROM pagos WHERE cliente_id = ? ORDER BY id DESC LIMIT 1', [c.id]))[0][0].id;
}

describe('PIN para anular notas de venta', () => {
  it('sin PIN o con un PIN equivocado no se anula; con el de hoy sí (también el Administrador lo escribe)', async () => {
    _fallos.clear();
    const id = await cobro();
    const sin = await admin.post(`/api/pagos/${id}/anular`, { motivo: 'Cobro duplicado' });
    assert.equal(sin.status, 403);
    assert.equal(sin.datos.pide_pin, true);
    const malo = await admin.post(`/api/pagos/${id}/anular`, { motivo: 'Cobro duplicado', pin: pinHoy() === '000000' ? '111111' : '000000' });
    assert.equal(malo.status, 403);
    assert.match(malo.datos.error, /PIN incorrecto/);
    const [[sigue]] = await ctx.pool.query('SELECT estado FROM pagos WHERE id = ?', [id]);
    assert.notEqual(sigue.estado, 'Cancelado', 'no se anuló');
    const ok = await admin.post(`/api/pagos/${id}/anular`, { motivo: 'Cobro duplicado', pin: pinHoy() });
    assert.equal(ok.status, 200, JSON.stringify(ok.datos));
  });

  it('cambia cada día y tiene 6 dígitos', () => {
    assert.match(pinDe('2026-11-17'), /^\d{6}$/);
    assert.notEqual(pinDe('2026-11-17'), pinDe('2026-11-18'));
  });

  it('solo el Administrador lo ve', async () => {
    const r = await admin.get('/api/seguridad/pin-anulacion');
    assert.equal(r.status, 200);
    assert.equal(r.datos.pin, pinHoy());
    const recep = await ctx.cliente().login('recepcion');
    assert.equal((await recep.get('/api/seguridad/pin-anulacion')).status, 403);
    assert.equal((await ctx.cliente().get('/api/seguridad/pin-anulacion')).status, 401);
  });

  it('5 intentos fallidos: 15 minutos sin poder anular, aviso en la campana y queda en la bitácora', async () => {
    _fallos.clear();
    const id = await cobro();
    const malo = pinHoy() === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) await admin.post(`/api/pagos/${id}/anular`, { motivo: 'Probando claves', pin: malo });
    const bloqueada = await admin.post(`/api/pagos/${id}/anular`, { motivo: 'Probando claves', pin: pinHoy() });
    assert.equal(bloqueada.status, 429, 'ni con el correcto mientras dura el bloqueo');
    const [[aviso]] = await ctx.pool.query("SELECT COUNT(*) AS n FROM notificaciones WHERE tipo = 'seguridad' AND titulo LIKE '%PIN de anulación%'");
    assert.ok(aviso.n >= 1);
    const [[bit]] = await ctx.pool.query("SELECT COUNT(*) AS n FROM bitacora WHERE accion = 'PIN_FALLIDO'");
    assert.ok(bit.n >= 5);
    _fallos.clear();
  });
});
