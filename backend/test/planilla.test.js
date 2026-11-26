// Planilla del personal (pedido del usuario): los pagos al personal son egresos del local en efectivo de la caja.
// Forma de pago por persona (mensual, quincenal, por hora con sus turnos o por clase); adelantos y bonos.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { iniciar } = require('./helpers/entorno');

let ctx, admin;
before(async () => { ctx = await iniciar(); admin = await ctx.cliente().login('admin'); });
after(() => ctx.cerrar());

async function persona(nombre) {
  const r = await admin.post('/api/usuarios', { nombre, correo: `planilla.${crypto.randomBytes(4).toString('hex')}@gmail.com`, password: 'ClavePlanilla2026', perfil: 'Recepcionista' });
  assert.equal(r.status, 201, JSON.stringify(r.datos));
  return r.datos.data.id;
}
// Efectivo suficiente en la caja de hoy para pagar
async function ponerEfectivo(monto) {
  const c = await ctx.crearClienta({});
  await ctx.pool.query("INSERT INTO pagos (cliente_id, monto, concepto, metodo_pago, estado, canal) VALUES (?, ?, 'Ingreso para planilla', 'Efectivo', 'Pagado', 'Presencial')", [c.id, monto]);
}

describe('Planilla', () => {
  // Si otra prueba ya cerró la caja de hoy, se aparta ese cierre mientras tanto (como en repartidores.test.js)
  let cierre = null;
  before(async () => {
    [[cierre]] = await ctx.pool.query('SELECT id FROM cierres_caja WHERE fecha = CURDATE()');
    if (cierre) await ctx.pool.query("UPDATE cierres_caja SET fecha = '2000-01-03' WHERE id = ?", [cierre.id]);
  });
  after(async () => { if (cierre) await ctx.pool.query('UPDATE cierres_caja SET fecha = CURDATE() WHERE id = ?', [cierre.id]); });

  it('sueldo mensual: adelanto que se descuenta, pago del resto, bono aparte; todo sale del efectivo de la caja', async () => {
    await ponerEfectivo(3000);
    const id = await persona('Ana Planilla Mensual');
    const mes = require('../src/utils/constantes').fechaLocal().slice(0, 7);
    const fila = async () => (await admin.get(`/api/caja/planilla?mes=${mes}`)).datos.personal.find(p => p.id === id);
    assert.equal((await fila()).forma_pago, null, 'sin configurar');
    assert.equal((await admin.post(`/api/caja/planilla/${id}/pagar`, { tipo: 'Sueldo', monto: 10 })).status === 200, true, 'se puede pagar aunque no tenga forma (monto a mano)');
    await ctx.pool.query("UPDATE egresos_caja SET estado = 'Anulado' WHERE usuario_id = ?", [id]);

    assert.equal((await admin.put(`/api/caja/planilla/${id}/forma`, { forma_pago: 'Mensual', sueldo: '' })).status, 400);
    assert.equal((await admin.put(`/api/caja/planilla/${id}/forma`, { forma_pago: 'Mensual', sueldo: '1200' })).status, 200);
    assert.equal((await fila()).falta, 1200);

    const efectivoAntes = (await admin.get('/api/caja')).datos.actual.esperadoEfectivo;
    const ad = await admin.post(`/api/caja/planilla/${id}/pagar`, { tipo: 'Adelanto', monto: 200, periodo: mes });
    assert.equal(ad.status, 200, JSON.stringify(ad.datos));
    let f = await fila();
    assert.deepEqual([f.adelantos, f.falta], [200, 1000], 'el adelanto se descuenta de lo que falta');
    assert.equal((await admin.post(`/api/caja/planilla/${id}/pagar`, { tipo: 'Sueldo', monto: 1000, periodo: mes })).status, 200);
    assert.equal((await admin.post(`/api/caja/planilla/${id}/pagar`, { tipo: 'Bono', monto: 50, periodo: mes, nota: 'Por cubrir el sábado' })).status, 200);
    f = await fila();
    assert.deepEqual([f.pagado, f.adelantos, f.bonos, f.falta], [1000, 200, 50, 0]);
    const efectivoDespues = (await admin.get('/api/caja')).datos.actual.esperadoEfectivo;
    assert.equal(Math.round((efectivoAntes - efectivoDespues) * 100) / 100, 1250, 'sale del efectivo de la caja');

    // Es un gasto del local (Sueldos) con su detalle
    const gastos = (await admin.get(`/api/caja/gastos?mes=${mes}`)).datos;
    assert.ok(gastos.gastos.some(g => g.categoria === 'Sueldos' && /Planilla · Ana Planilla Mensual · Bono/.test(g.motivo)));
    // Anular devuelve el efectivo y vuelve a faltar
    const r = await admin.get(`/api/caja/planilla?mes=${mes}`);
    const sueldo = r.datos.movimientos.find(m => m.persona === 'Ana Planilla Mensual' && m.tipo === 'Sueldo' && m.estado === 'Activo');
    assert.equal((await admin.post(`/api/caja/egresos/${sueldo.id}/anular`, { motivo: 'Me equivoqué de monto' })).status, 200);
    assert.equal((await fila()).falta, 1000);
  });

  it('por hora: las horas salen de sus turnos del mes; por clase se escriben al pagar', async () => {
    await ponerEfectivo(1000);
    const id = await persona('Beto Planilla Horas');
    await admin.put(`/api/caja/planilla/${id}/forma`, { forma_pago: 'Por hora', tarifa: '10' });
    await ctx.pool.query("INSERT INTO asistencias_personal (usuario_id, tipo, entrada, salida, metodo) VALUES (?, 'Turno', NOW() - INTERVAL 5 HOUR, NOW() - INTERVAL 1 HOUR, 'Manual')", [id]);
    const mes = require('../src/utils/constantes').fechaLocal().slice(0, 7);
    let f = (await admin.get(`/api/caja/planilla?mes=${mes}`)).datos.personal.find(p => p.id === id);
    assert.deepEqual([f.horas, f.corresponde, f.falta], [4, 40, 40]);
    assert.equal((await admin.post(`/api/caja/planilla/${id}/pagar`, { tipo: 'Horas', monto: 40, periodo: mes })).status, 400, 'sin horas no');
    assert.equal((await admin.post(`/api/caja/planilla/${id}/pagar`, { tipo: 'Horas', cantidad: 4, monto: 40, periodo: mes })).status, 200);
    f = (await admin.get(`/api/caja/planilla?mes=${mes}`)).datos.personal.find(p => p.id === id);
    assert.equal(f.falta, 0);
    // Por clase
    await admin.put(`/api/caja/planilla/${id}/forma`, { forma_pago: 'Por clase', tarifa: '25' });
    assert.equal((await admin.post(`/api/caja/planilla/${id}/pagar`, { tipo: 'Clases', cantidad: 3, monto: 75, periodo: mes })).status, 200);
    // Más de lo que hay en la caja: no
    const mucho = await admin.post(`/api/caja/planilla/${id}/pagar`, { tipo: 'Bono', monto: 99999, periodo: mes });
    assert.equal(mucho.status, 400);
    // Sin sesión no
    assert.equal((await ctx.cliente().get('/api/caja/planilla')).status, 401);
  });
});
