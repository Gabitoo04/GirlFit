// Mi cuenta y la app: asistencias por periodo (esta semana, este mes, mes pasado, todas), de a 5 con "Ver más"
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx;
before(async () => { ctx = await iniciar(); });
after(() => ctx.cerrar());

// Ingresos de la clienta: "hace N días" a las 08:00
async function ingresos(clienteId, dias) {
  for (const d of dias) {
    await ctx.pool.query(
      "INSERT INTO asistencias (cliente_id, estado, observaciones, fecha_hora) VALUES (?, 'Ingreso Exitoso', 'Prueba', CURDATE() - INTERVAL ? DAY + INTERVAL 8 HOUR)", [clienteId, d]);
  }
}

describe('Asistencias en Mi cuenta', () => {
  it('se ven 5 y "Ver más" trae las siguientes, sin repetir', async () => {
    const c = await ctx.crearClienta({ conMembresia: true });
    await ingresos(c.id, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    const cuenta = ctx.cliente();
    await ctx.entrarMiCuenta(cuenta, c.dni);
    const r = await cuenta.get(`/api/publico/mi-cuenta?cliente=${c.id}`);
    assert.equal(r.datos.asistencias.length, 5, 'el resumen trae solo las 5 últimas');

    const p1 = (await cuenta.get(`/api/publico/mi-cuenta/asistencias?cliente=${c.id}&periodo=todo`)).datos;
    assert.deepEqual([p1.asistencias.length, p1.total, p1.hay_mas], [5, 12, true]);
    const p2 = (await cuenta.get(`/api/publico/mi-cuenta/asistencias?cliente=${c.id}&periodo=todo&desde=5&cantidad=10`)).datos;
    assert.deepEqual([p2.asistencias.length, p2.hay_mas], [7, false]);
    const todas = [...p1.asistencias, ...p2.asistencias].map(a => a.fecha);
    assert.equal(new Set(todas).size, 12, 'ninguna se repite');
    assert.deepEqual(todas, [...todas].sort().reverse(), 'de la más nueva a la más antigua');
  });

  it('filtra por esta semana, este mes y el mes pasado', async () => {
    const c = await ctx.crearClienta({ conMembresia: true });
    await ingresos(c.id, [0, 40, 45]);
    const cuenta = ctx.cliente();
    await ctx.entrarMiCuenta(cuenta, c.dni);
    const ver = async (periodo) => (await cuenta.get(`/api/publico/mi-cuenta/asistencias?cliente=${c.id}&periodo=${periodo}`)).datos;
    assert.equal((await ver('semana')).total, 1);
    assert.equal((await ver('mes')).total, 1);
    assert.equal((await ver('todo')).total, 3);
    const [[{ esperadas }]] = await ctx.pool.query(
      `SELECT COUNT(*) AS esperadas FROM asistencias WHERE cliente_id = ? AND fecha_hora >= DATE_FORMAT(CURDATE() - INTERVAL 1 MONTH, '%Y-%m-01')
         AND fecha_hora < DATE_FORMAT(CURDATE(), '%Y-%m-01')`, [c.id]);
    assert.equal((await ver('mes_pasado')).total, Number(esperadas));
    assert.equal((await ver('cualquiera')).periodo, 'mes', 'un periodo inventado vuelve a "este mes"');
  });

  it('una socia no ve las asistencias de otra', async () => {
    const yo = await ctx.crearClienta({ conMembresia: true });
    const otra = await ctx.crearClienta({ conMembresia: true });
    const cuenta = ctx.cliente();
    await ctx.entrarMiCuenta(cuenta, yo.dni);
    assert.equal((await cuenta.get(`/api/publico/mi-cuenta/asistencias?cliente=${otra.id}`)).status, 401);
    assert.equal((await ctx.cliente().get(`/api/publico/mi-cuenta/asistencias?cliente=${yo.id}`)).status, 401, 'sin sesión');
  });
});
