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

// Pedido del 20/11/2026: gastos del local (luz, agua, alquiler...) de cualquier fecha y con cualquier medio
describe('Caja: gastos del local', () => {
  it('con Yape/transferencia/tarjeta se anotan en cualquier fecha y no tocan el cierre; con efectivo de la caja solo hoy', async () => {
    await pago('Efectivo', 300);
    const antes = await caja();
    const mesPasado = (() => { const d = new Date(`${hoy}T12:00:00`); d.setDate(1); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 10); })();
    const luz = await admin.post('/api/caja/egresos', { monto: 180, categoria: 'Luz', medio: 'Transferencia', fecha: mesPasado, motivo: 'Recibo de luz (Ensa)' });
    assert.equal(luz.status, 201, JSON.stringify(luz.datos));
    assert.deepEqual([luz.datos.fecha, luz.datos.medio], [mesPasado, 'Transferencia']);
    assert.equal((await caja()).esperadoEfectivo, antes.esperadoEfectivo, 'no toca el efectivo de la caja');
    const agua = await admin.post('/api/caja/egresos', { monto: 45.5, categoria: 'Agua', medio: 'Yape/Plin', motivo: 'Recibo de agua (Epsel)' });
    assert.equal(agua.status, 201);
    assert.equal((await admin.post('/api/caja/egresos', { monto: 10, categoria: 'Luz', medio: 'Efectivo de caja', fecha: mesPasado, motivo: 'Recibo atrasado' })).status, 400, 'efectivo de caja: solo hoy');
    assert.equal((await admin.post('/api/caja/egresos', { monto: 10, categoria: 'Luz', medio: 'Cheque', motivo: 'Recibo de luz' })).status, 400, 'medio inválido');
    assert.equal((await admin.post('/api/caja/egresos', { monto: 10, categoria: 'Luz', medio: 'Transferencia', fecha: '2099-01-01', motivo: 'Recibo de luz' })).status, 400, 'fecha futura');
    const sueldo = await admin.post('/api/caja/egresos', { monto: 50, categoria: 'Pago a repartidor', medio: 'Efectivo de caja', motivo: 'Envíos de la semana' });
    assert.equal(sueldo.status, 201);
    assert.equal((await caja()).esperadoEfectivo, Math.round((antes.esperadoEfectivo - 50) * 100) / 100, 'el de efectivo sí se resta');

    // Foto del recibo
    const jpg = await require('sharp')({ create: { width: 900, height: 1400, channels: 3, background: '#ffffff' } }).jpeg().toBuffer();
    assert.equal((await admin.binario(`/api/caja/egresos/${agua.datos.id}/foto`, jpg, 'image/jpeg')).status, 200);
    assert.equal((await admin.crudo(`/api/caja/egresos/${agua.datos.id}/foto`)).headers.get('content-type'), 'image/jpeg');

    // Lista del mes con totales por tipo
    const g = (await admin.get(`/api/caja/gastos?mes=${hoy.slice(0, 7)}`)).datos;
    const deAgua = g.gastos.find(x => x.id === agua.datos.id);
    assert.deepEqual([deAgua.tiene_foto, deAgua.anulable, deAgua.medio], [true, true, 'Yape/Plin']);
    assert.ok(g.porCategoria.find(c => c.nombre === 'Agua').total >= 45.5);
    const pasado = (await admin.get(`/api/caja/gastos?mes=${mesPasado.slice(0, 7)}&categoria=Luz`)).datos;
    assert.ok(pasado.gastos.some(x => x.id === luz.datos.id));
    assert.equal((await admin.get('/api/caja/gastos?mes=2099-01')).status, 400);

    // Uno de otra fecha pagado por transferencia se puede anular; ya no suma
    assert.equal((await admin.post(`/api/caja/egresos/${luz.datos.id}/anular`, { motivo: 'Se anotó dos veces' })).status, 200);
    const despues = (await admin.get(`/api/caja/gastos?mes=${mesPasado.slice(0, 7)}&categoria=Luz`)).datos;
    assert.equal(despues.gastos.find(x => x.id === luz.datos.id).estado, 'Anulado');

    // Reportes: el total de gastos del período
    const rep = (await admin.get(`/api/reportes/ingresos?desde=${hoy}&hasta=${hoy}`)).datos;
    assert.ok(rep.gastos.total >= 95.5);
  });
});
