// Salidas de efectivo (egresos) en Caja y Monitor de caja en Auditoría: ingresos por medio (Efectivo, POS,
// Yape/Plin, Online), egresos y anulados.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');
const { fechaLocal } = require('../src/utils/constantes');

let ctx, admin;
before(async () => { ctx = await iniciar(); admin = await ctx.cliente().login('admin'); });
after(() => ctx.cerrar());

const hoy = fechaLocal();
async function pago(metodo, monto, { canal = 'Presencial', estado = 'Pagado' } = {}) {
  const c = await ctx.crearClienta();
  const [r] = await ctx.pool.query(
    'INSERT INTO pagos (cliente_id, concepto, monto, metodo_pago, canal, estado) VALUES (?, ?, ?, ?, ?, ?)', [c.id, 'Prueba caja', monto, metodo, canal, estado]);
  return r.insertId;
}
const caja = async () => (await admin.get(`/api/caja?fecha=${hoy}`)).datos.actual;
const monitor = async () => (await admin.get(`/api/auditoria/caja?desde=${hoy}&hasta=${hoy}`)).datos;
const medio = (m, nombre) => m.resumen.porMedio.find(x => x.medio === nombre);

describe('Caja: salidas de efectivo', () => {
  it('se restan del efectivo esperado, se validan y se pueden anular (no se borran)', async () => {
    await pago('Efectivo', 200);
    const antes = await caja();
    const r = await admin.post('/api/caja/egresos', { monto: 35.5, categoria: 'Compra', motivo: 'Útiles de limpieza' });
    assert.equal(r.status, 201, JSON.stringify(r.datos));
    const con = await caja();
    assert.equal(con.esperadoEfectivo, Math.round((antes.esperadoEfectivo - 35.5) * 100) / 100);
    assert.equal(con.totalEgresos, Math.round((antes.totalEgresos + 35.5) * 100) / 100);

    assert.equal((await admin.post('/api/caja/egresos', { monto: 0, categoria: 'Compra', motivo: 'Nada' })).status, 400);
    assert.equal((await admin.post('/api/caja/egresos', { monto: 10, categoria: 'Fiesta', motivo: 'Torta' })).status, 400, 'tipo inválido');
    assert.equal((await admin.post('/api/caja/egresos', { monto: 10, categoria: 'Otro', motivo: '' })).status, 400, 'sin motivo');
    const demasiado = await admin.post('/api/caja/egresos', { monto: 999999, categoria: 'Retiro del dueño', motivo: 'Retiro grande' });
    assert.equal(demasiado.status, 400, 'no se saca más de lo que hay');

    assert.equal((await admin.post(`/api/caja/egresos/${r.datos.id}/anular`, {})).status, 400, 'sin motivo');
    assert.equal((await admin.post(`/api/caja/egresos/${r.datos.id}/anular`, { pin: require('./helpers/pin')(), motivo: 'Me equivoqué de monto' })).status, 200);
    assert.equal((await caja()).esperadoEfectivo, antes.esperadoEfectivo, 'al anular vuelve el efectivo');
    const [[fila]] = await ctx.pool.query('SELECT estado, anulado_motivo FROM egresos_caja WHERE id = ?', [r.datos.id]);
    assert.deepEqual([fila.estado, fila.anulado_motivo], ['Anulado', 'Me equivoqué de monto']);
    assert.equal((await admin.post(`/api/caja/egresos/${r.datos.id}/anular`, { pin: require('./helpers/pin')(), motivo: 'Otra vez' })).status, 400, 'ya anulada');
  });

  it('el efectivo esperado solo cuenta el efectivo cobrado en recepción (no POS, Yape ni web)', async () => {
    const antes = await caja();
    await pago('Tarjeta', 50);
    await pago('Yape', 30);
    await pago('Tarjeta', 80, { canal: 'En línea' });
    const despues = await caja();
    assert.equal(despues.esperadoEfectivo, antes.esperadoEfectivo);
    assert.equal(despues.porMedio.find(m => m.medio === 'POS').total, Math.round((antes.porMedio.find(m => m.medio === 'POS').total + 50) * 100) / 100);
    assert.equal(despues.porMedio.find(m => m.medio === 'Online').total, Math.round((antes.porMedio.find(m => m.medio === 'Online').total + 80) * 100) / 100);
  });
});

describe('Auditoría: monitor de caja', () => {
  it('separa los ingresos por medio y muestra egresos y anulados con su etiqueta', async () => {
    const antes = await monitor();
    const ids = {
      efectivo: await pago('Efectivo', 100),
      pos: await pago('Tarjeta', 60),
      yape: await pago('Plin', 40),
      transferencia: await pago('Transferencia', 25),
      online: await pago('Yape', 90, { canal: 'En línea' }),
      anulado: await pago('Efectivo', 70, { estado: 'Cancelado' })
    };
    const egreso = (await admin.post('/api/caja/egresos', { monto: 20, categoria: 'Pago a proveedor', motivo: 'Agua de mesa' })).datos;
    const m = await monitor();
    const suma = (n, k) => Math.round((medio(antes, n).total + k) * 100) / 100;
    assert.equal(medio(m, 'Efectivo').total, suma('Efectivo', 100));
    assert.equal(medio(m, 'POS').total, suma('POS', 60));
    assert.equal(medio(m, 'Yape/Plin').total, suma('Yape/Plin', 65), 'Plin y transferencia van en Yape/Plin');
    assert.equal(medio(m, 'Online').total, suma('Online', 90), 'lo pagado en la web va en Online aunque sea con Yape');
    assert.equal(m.resumen.anulados.pagos.cantidad, antes.resumen.anulados.pagos.cantidad + 1);
    assert.equal(m.resumen.egresos.total, Math.round((antes.resumen.egresos.total + 20) * 100) / 100);

    const mov = (origen, id) => m.movimientos.find(x => x.origen === origen && x.id === id);
    assert.deepEqual([mov('pago', ids.pos).tipo, mov('pago', ids.pos).medio], ['Ingreso', 'POS']);
    assert.deepEqual([mov('pago', ids.online).tipo, mov('pago', ids.online).medio], ['Ingreso', 'Online']);
    assert.equal(mov('pago', ids.anulado).tipo, 'Anulado');
    assert.deepEqual([mov('egreso', egreso.id).tipo, mov('egreso', egreso.id).medio], ['Egreso', 'Efectivo']);
  });

  it('solo con el permiso de Auditoría', async () => {
    const recepcion = await ctx.cliente().login('recepcion');
    assert.equal((await recepcion.get('/api/auditoria/caja')).status, 403);
  });
});
