// Progreso en Mi cuenta: "Hice mi entrenamiento de hoy", racha de semanas y últimas 8 semanas.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx;
before(async () => { ctx = await iniciar(); });
after(() => ctx.cerrar());

async function socia() {
  const c = await ctx.crearClienta({ conMembresia: true });
  const correo = `progreso.${c.dni}@prueba.com`;
  await ctx.pool.query('UPDATE clientes SET correo = ?, telefono = ? WHERE id = ?', [correo, '9' + c.dni, c.id]);
  const web = ctx.cliente();
  await web.post('/api/publico/mi-cuenta/codigo', { documento: c.dni, contacto: correo });
  assert.equal((await web.post('/api/publico/mi-cuenta/ingresar', { documento: c.dni, contacto: correo, codigo: '123456' })).status, 200);
  return { ...c, web };
}

describe('Progreso en Mi cuenta', () => {
  it('marca el entrenamiento de hoy, cambia la duración y se puede deshacer', async () => {
    const s = await socia();
    let p = (await s.web.get('/api/publico/mi-cuenta/progreso')).datos;
    assert.equal(p.hoy, null);
    assert.equal(p.semanas.length, 8);
    p = (await s.web.post('/api/publico/mi-cuenta/entrenamientos', { minutos: 45 })).datos;
    assert.deepEqual(p.hoy, { minutos: 45 });
    assert.equal(p.este_mes.sesiones, 1);
    assert.equal(p.este_mes.minutos, 45);
    p = (await s.web.post('/api/publico/mi-cuenta/entrenamientos', { minutos: 60 })).datos;
    assert.equal(p.este_mes.sesiones, 1, 'una sola vez por día');
    assert.equal(p.hoy.minutos, 60);
    p = (await s.web.post('/api/publico/mi-cuenta/entrenamientos/deshacer', {})).datos;
    assert.equal(p.hoy, null);
    assert.equal((await s.web.post('/api/publico/mi-cuenta/entrenamientos', { minutos: 5 })).status, 400);
  });

  it('racha: semanas seguidas con al menos un entrenamiento', async () => {
    const s = await socia();
    // La semana pasada y la anterior (lunes de cada una + 1 día), y nada esta semana: la racha sigue viva (2)
    await ctx.pool.query(
      `INSERT INTO entrenamientos (cliente_id, fecha, minutos) VALUES
       (?, CURDATE() - INTERVAL WEEKDAY(CURDATE()) DAY - INTERVAL 6 DAY, 60),
       (?, CURDATE() - INTERVAL WEEKDAY(CURDATE()) DAY - INTERVAL 13 DAY, 45)`, [s.id, s.id]);
    let p = (await s.web.get('/api/publico/mi-cuenta/progreso')).datos;
    assert.equal(p.racha_semanas, 2);
    assert.deepEqual(p.semanas.slice(-3).map(x => x.sesiones), [1, 1, 0]);
    p = (await s.web.post('/api/publico/mi-cuenta/entrenamientos', { minutos: 30 })).datos;
    assert.equal(p.racha_semanas, 3, 'entrenar esta semana suma');
    assert.equal(p.total, 3);
  });

  it('una cuenta no puede marcar ni ver el progreso de otra; sin sesión, nada', async () => {
    const a = await socia(), b = await socia();
    assert.equal((await a.web.post('/api/publico/mi-cuenta/entrenamientos', { cliente_id: b.id, minutos: 60 })).status, 401);
    assert.equal((await a.web.get(`/api/publico/mi-cuenta/progreso?cliente=${b.id}`)).status, 401);
    assert.equal((await ctx.cliente().get('/api/publico/mi-cuenta/progreso')).status, 401);
  });
});
