// Rutina según el ciclo menstrual: la socia anota su periodo y ve la fase con la intensidad sugerida. Datos de salud:
// solo con su sesión, se aprende lo que dura su ciclo y al dejar de usarlo se borra todo.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');
const ciclo = require('../src/services/cicloService');
const { fechaLocal, sumarDias } = require('../src/utils/constantes');

let ctx, web, socia;
before(async () => {
  ctx = await iniciar();
  web = ctx.cliente();
  socia = await ctx.crearClienta({ conMembresia: true });
  await ctx.entrarMiCuenta(web, socia.dni);
});
after(() => ctx.cerrar());

describe('Ciclo menstrual', () => {
  it('las fases salen del día del ciclo', () => {
    assert.deepEqual([1, 5, 6, 12, 13, 14, 15, 16, 28].map(d => ciclo.faseDe(d, 28, 5)),
      ['menstrual', 'menstrual', 'folicular', 'folicular', 'ovulatoria', 'ovulatoria', 'ovulatoria', 'lutea', 'lutea']);
    assert.equal(ciclo.cicloAprendido(['2026-01-01', '2026-01-31', '2026-03-02'], 28), 30);
    assert.equal(ciclo.cicloAprendido(['2026-01-01', '2026-01-05'], 27), 27, 'los tramos raros no cuentan');
  });

  it('sin sesión no se ve; con su sesión lo activa, anota su periodo y ve su fase', async () => {
    assert.equal((await ctx.cliente().get('/api/publico/mi-cuenta/ciclo')).status, 401);
    assert.equal((await web.get('/api/publico/mi-cuenta/ciclo')).datos.activo, false);
    const hoy = fechaLocal();
    const r = await web.post('/api/publico/mi-cuenta/ciclo', { duracion_ciclo: 28, duracion_periodo: 5, inicio: sumarDias(hoy, -20) });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal(r.datos.dia, 21);
    assert.equal(r.datos.fase.clave, 'lutea');
    assert.equal(r.datos.proximo_periodo, sumarDias(hoy, 8));
    // Anotar otro día a menos de 10 días es el mismo periodo: se queda el primero
    assert.equal((await web.post('/api/publico/mi-cuenta/ciclo/periodo', { fecha: sumarDias(hoy, -18) })).datos.ultimo_inicio, sumarDias(hoy, -20));
    assert.equal(r.datos.tramos.length, 4);
    // Fecha futura: no
    assert.equal((await web.post('/api/publico/mi-cuenta/ciclo/periodo', { fecha: sumarDias(hoy, 2) })).status, 400);
    // Llega el periodo hoy: día 1, menstruación; el tramo de 20 días es muy corto y no cambia el promedio
    const hoyR = await web.post('/api/publico/mi-cuenta/ciclo/periodo', {});
    assert.equal(hoyR.datos.fase.clave, 'menstrual');
    assert.equal(hoyR.datos.dia, 1);
    assert.equal(hoyR.datos.ciclo_promedio, 28);
    // Se equivocó: lo quita
    const q = await web.post('/api/publico/mi-cuenta/ciclo/periodo/quitar', { fecha: hoy });
    assert.equal(q.datos.ultimo_inicio, sumarDias(hoy, -20));
  });

  it('aprende lo que dura su ciclo y avisa si se atrasa', async () => {
    const [[c]] = await ctx.pool.query('SELECT id FROM clientes WHERE documento = ?', [socia.dni]);
    const hoy = fechaLocal();
    await ctx.pool.query('DELETE FROM ciclo_periodos WHERE cliente_id = ?', [c.id]);
    for (const d of [-96, -64, -32]) await ctx.pool.query('INSERT INTO ciclo_periodos (cliente_id, inicio) VALUES (?, ?)', [c.id, sumarDias(hoy, d)]);
    const d = (await web.get('/api/publico/mi-cuenta/ciclo')).datos;
    assert.equal(d.ciclo_promedio, 32);
    assert.equal(d.retraso, 1);
    assert.equal(d.fase.clave, 'lutea');
    assert.equal(d.proximo_periodo, null);
  });

  it('dejar de usarlo borra todo de verdad', async () => {
    const [[c]] = await ctx.pool.query('SELECT id FROM clientes WHERE documento = ?', [socia.dni]);
    assert.equal((await web.post('/api/publico/mi-cuenta/ciclo/borrar', {})).datos.activo, false);
    const [[n]] = await ctx.pool.query('SELECT (SELECT COUNT(*) FROM ciclo_periodos WHERE cliente_id = ?) + (SELECT COUNT(*) FROM ciclo_menstrual WHERE cliente_id = ?) AS n', [c.id, c.id]);
    assert.equal(Number(n.n), 0);
  });
});
