// Historial de una clienta que vuelve (lo que ve recepción debajo del nombre en el escáner facial)
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx;
const historial = () => require('../src/services/historialRegresoService');
const clientas = [];

// Clienta con membresías [desde, hasta] en días respecto de hoy (negativo = pasado) y asistencias en esos días
async function clienta({ membresias = [], asistencias = [], congelamientos = [], canceladas = [] }) {
  const c = await ctx.crearClienta({});
  clientas.push(c.id);
  const ids = [];
  for (const [i, [d, h]] of membresias.entries()) {
    const [r] = await ctx.pool.query(
      `INSERT INTO clientes_membresias (cliente_id, tipo, precio, fecha_inicio, fecha_vencimiento, estado)
       VALUES (?, ?, 100, CURDATE() + INTERVAL ? DAY, CURDATE() + INTERVAL ? DAY, ?)`,
      [c.id, `Mensual ${i + 1}`, d, h, canceladas.includes(i) ? 'Cancelada' : (h < 0 ? 'Vencida' : 'Activa')]);
    ids.push(r.insertId);
  }
  for (const d of asistencias) {
    await ctx.pool.query("INSERT INTO asistencias (cliente_id, fecha_hora, estado) VALUES (?, CURDATE() + INTERVAL ? DAY + INTERVAL 9 HOUR, 'Ingreso Exitoso')", [c.id, d]);
  }
  for (const { membresia, desde, hasta, estado = 'Terminado' } of congelamientos) {
    await ctx.pool.query(
      `INSERT INTO congelamientos (membresia_id, desde, hasta, dias, motivo, estado)
       VALUES (?, CURDATE() + INTERVAL ? DAY, CURDATE() + INTERVAL ? DAY, ?, 'Viaje', ?)`,
      [ids[membresia], desde, hasta, hasta - desde + 1, estado]);
  }
  return c.id;
}

before(async () => { ctx = await iniciar(); });
after(async () => {
  if (clientas.length) {
    await ctx.pool.query('DELETE g FROM congelamientos g JOIN clientes_membresias cm ON cm.id = g.membresia_id WHERE cm.cliente_id IN (?)', [clientas]);
    await ctx.pool.query('DELETE FROM asistencias WHERE cliente_id IN (?)', [clientas]);
    await ctx.pool.query('DELETE FROM clientes_membresias WHERE cliente_id IN (?)', [clientas]);
    await ctx.pool.query('DELETE FROM clientes WHERE id IN (?)', [clientas]);
  }
  await ctx.cerrar();
});

describe('Historial de la clienta que vuelve', () => {
  it('clienta de siempre, sin cortes: no se avisa nada', async () => {
    const id = await clienta({ membresias: [[-60, -31], [-30, 0], [1, 30]], asistencias: [-50, -20, -1] });
    assert.equal(await historial().obtener(id), null);
  });

  it('clienta nueva: no se avisa nada', async () => {
    const id = await clienta({ membresias: [[0, 29]] });
    assert.equal(await historial().obtener(id), null);
  });

  it('volvió después de 3 años con membresía nueva', async () => {
    const id = await clienta({ membresias: [[-1460, -1431], [-1430, -1096], [0, 29]], asistencias: [-1450, -1440, -1200, -1100] });
    const h = await historial().obtener(id);
    assert.ok(h);
    assert.equal(h.volvio, true);
    assert.equal(h.sinMembresia, false);
    assert.match(h.resumen, /Fue socia 365 días \(1 año\) · no venía hace 3 años/);
    assert.equal(h.dias_socia, 365, 'solo cuenta lo que fue socia antes de irse');
    assert.equal(h.dias_ausencia, 1100);
    assert.equal(h.dias_sin_membresia, 1095, 'del día siguiente a la última visita hasta ayer, sin membresía');
    assert.equal(h.total_asistencias, 4);
    assert.equal(h.membresias.length, 3);
    assert.equal(h.membresias[0].tipo, 'Mensual 3'); // la más reciente primero
    assert.deepEqual(h.membresias.map(m => m.periodo), ['ahora', 'antes', 'antes']);
    assert.equal(h.membresias[2].asistencias, 2);
  });

  it('tiempo exacto: años, meses y días según el calendario', () => {
    const { duracionExacta } = historial();
    assert.equal(duracionExacta('2023-10-30', '2026-11-06'), '3 años y 7 días');
    assert.equal(duracionExacta('2023-09-30', '2026-11-06'), '3 años, 1 mes y 7 días');
    assert.equal(duracionExacta('2026-01-31', '2026-03-01'), '1 mes y 1 día');
    assert.equal(duracionExacta('2026-11-05', '2026-11-06'), '1 día');
  });

  it('las membresías repetidas (borrado lógico) no salen ni suman', async () => {
    const id = await clienta({ membresias: [[-1460, -1431], [-1460, -1431], [0, 29]], asistencias: [-1450] });
    const [[a, b]] = [(await ctx.pool.query('SELECT id FROM clientes_membresias WHERE cliente_id = ? ORDER BY id LIMIT 2', [id]))[0]];
    await ctx.pool.query("UPDATE clientes_membresias SET duplicada_de = ?, estado = 'Cancelada' WHERE id = ?", [a.id, b.id]);
    const h = await historial().obtener(id);
    assert.equal(h.membresias.length, 2, JSON.stringify(h.membresias));
    assert.equal(h.dias_socia, 30);
  });

  it('se le venció y renovó un día tarde: también se avisa', async () => {
    const id = await clienta({ membresias: [[-30, -2], [0, 29]], asistencias: [-5] });
    const h = await historial().obtener(id);
    assert.equal(h.volvio, true);
    assert.match(h.resumen, /no venía hace 5 días/);
  });

  it('ex socia que llega sin membresía', async () => {
    const id = await clienta({ membresias: [[-200, -100]], asistencias: [-150] });
    const h = await historial().obtener(id);
    assert.equal(h.sinMembresia, true);
    assert.match(h.resumen, /sin membresía vigente/);
  });

  it('vuelve justo al terminar su congelamiento: se ven los días que le quedan para congelar', async () => {
    const id = await clienta({ membresias: [[-60, 30]], asistencias: [-45], congelamientos: [{ membresia: 0, desde: -10, hasta: -1 }] });
    const h = await historial().obtener(id);
    assert.equal(h.volvio, false);
    assert.equal(h.congelamiento, true);
    assert.match(h.resumen, /Volvió de congelar su membresía 10 días · le quedan 20 de 30 días para congelar/);
    assert.equal(h.membresias[0].congelamientos[0].dias, 10);
    assert.deepEqual(h.membresias[0].cupo_congelamiento, { maximo: 30, usados: 10, quedan: 20 });
  });

  it('vuelve tarde de su congelamiento: se ven los días que no vino', async () => {
    const id = await clienta({ membresias: [[-60, 30]], asistencias: [-45], congelamientos: [{ membresia: 0, desde: -40, hasta: -11 }] });
    const h = await historial().obtener(id);
    assert.match(h.resumen, /Congeló su membresía 30 días · terminó el \d\d\/\d\d y llegó 10 días después/);
  });

  it('sigue congelada hoy: se ve hasta cuándo', async () => {
    const id = await clienta({ membresias: [[-60, 30]], asistencias: [-45], congelamientos: [{ membresia: 0, desde: -5, hasta: 2, estado: 'Activo' }] });
    const h = await historial().obtener(id);
    assert.match(h.resumen, /Membresía congelada hasta el \d\d\/\d\d · faltan 3 días/);
  });

  it('un congelamiento de hace años, seguido de una ausencia larga, no es "vuelve de un congelamiento"', async () => {
    const id = await clienta({ membresias: [[-1200, -1100], [0, 29]], asistencias: [-1190], congelamientos: [{ membresia: 0, desde: -1150, hasta: -1121 }] });
    const h = await historial().obtener(id);
    assert.equal(h.volvio, true);
    assert.equal(h.congelamiento, false);
    assert.doesNotMatch(h.resumen, /congelamiento/);
    assert.equal(h.membresias[1].congelamientos.length, 1, 'el detalle sí lo muestra');
  });

  it('con membresías que se superponen, cada asistencia se cuenta una vez en el total', async () => {
    const id = await clienta({ membresias: [[-400, -341], [-390, -331], [0, 29]], asistencias: [-380, -370] });
    const h = await historial().obtener(id);
    assert.equal(h.total_asistencias, 2);
  });

  it('un pago anulado (cancelada sin asistencias) no cuenta como tiempo de socia', async () => {
    const id = await clienta({ membresias: [[-100, -71], [0, 29]], canceladas: [0] });
    assert.equal(await historial().obtener(id), null);
  });

  it('dada de baja (cancelada con asistencias) y vuelve: se avisa', async () => {
    const id = await clienta({ membresias: [[-100, 30], [0, 29]], asistencias: [-90, -80], canceladas: [0] });
    const h = await historial().obtener(id);
    assert.equal(h.volvio, true);
    assert.equal(h.membresias.find(m => m.estado === 'Cancelada').asistencias, 2);
  });
});
