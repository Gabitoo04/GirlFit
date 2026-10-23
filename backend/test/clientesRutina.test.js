// Clientes: al tocar el nombre se ve la rutina activa de la clienta (GET /api/clientes/:id/rutina)
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx, admin, rutinaId;
const clientas = [];

before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  const ejercicios = JSON.stringify([
    { diaSemana: 3, musculos: [{ nombre: 'Piernas', ejercicios: ['Sentadilla', 'Prensa'] }] },
    { diaSemana: 1, musculos: [{ nombre: 'Pecho', ejercicios: ['Press de banca'] }] }
  ]);
  const [r] = await ctx.pool.query(
    "INSERT INTO rutinas (nombre, dias_semana, grupos_musculares, ejercicios, estado) VALUES ('Rutina de prueba', 'Lunes, Miércoles', 'Pecho, Piernas', ?, 'Activa')", [ejercicios]);
  rutinaId = r.insertId;
});
after(async () => {
  try {
    await ctx.pool.query('DELETE FROM cliente_rutinas WHERE rutina_id = ?', [rutinaId]);
    await ctx.pool.query('DELETE FROM rutinas WHERE id = ?', [rutinaId]);
    if (clientas.length) await ctx.pool.query('DELETE FROM clientes WHERE id IN (?)', [clientas]);
  } finally {
    await ctx.cerrar();
  }
});

describe('Rutina de una clienta desde Clientes', () => {
  it('devuelve su rutina activa ordenada por días, con sus indicaciones', async () => {
    const c = await ctx.crearClienta();
    clientas.push(c.id);
    await ctx.pool.query("INSERT INTO cliente_rutinas (cliente_id, rutina_id, desde, estado, observaciones) VALUES (?, ?, CURDATE(), 'Activa', '3 series de 12')", [c.id, rutinaId]);
    const r = await admin.get(`/api/clientes/${c.id}/rutina`);
    assert.equal(r.status, 200);
    assert.equal(r.datos.nombre, 'Rutina de prueba');
    assert.equal(r.datos.observaciones, '3 series de 12');
    assert.deepEqual(r.datos.dias.map(d => d.dia), ['Lunes', 'Miércoles']);
    assert.deepEqual(r.datos.dias[1].musculos[0], { nombre: 'Piernas', ejercicios: ['Sentadilla', 'Prensa'] });
  });

  it('sin rutina activa responde null', async () => {
    const c = await ctx.crearClienta();
    clientas.push(c.id);
    const r = await admin.get(`/api/clientes/${c.id}/rutina`);
    assert.equal(r.status, 200);
    assert.equal(r.datos, null);
  });

  it('solo con acceso a Clientes', async () => {
    const recepcion = await ctx.cliente().login('recepcion'); // en las pruebas no tiene el módulo Clientes
    assert.equal((await recepcion.get(`/api/clientes/${clientas[0]}/rutina`)).status, 403);
  });
});
