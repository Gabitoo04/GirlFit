// Membresías "solo en el local" (no se ven ni se venden en la web ni en la app) y la recomendada elegida en el panel.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx, admin;
before(async () => { ctx = await iniciar(); admin = await ctx.cliente().login('admin'); });
after(async () => {
  await ctx.pool.query("UPDATE membresias SET recomendada = 0, estado = 'Eliminado' WHERE nombre LIKE 'Prueba web %'"); // no confunden a otras pruebas
  await ctx.cerrar();
});

const crearPlan = async (extra = {}) => {
  const r = await admin.post('/api/catalogo', { nombre: `Prueba web ${Date.now()}${Math.floor(Math.random() * 1000)}`, precio: 55, duracion_dias: 30, ...extra });
  assert.ok([200, 201].includes(r.status), JSON.stringify(r.datos));
  return r.datos;
};
const planesWeb = async () => (await ctx.cliente().get('/api/publico/planes')).datos;

describe('Membresías en la web', () => {
  it('"solo en el local": no aparece en la web ni se puede comprar en línea, pero sigue en el panel', async () => {
    const p = await crearPlan({ en_web: false });
    assert.equal((await planesWeb()).some(x => x.id === p.id), false, 'no se publica');
    const panel = await admin.get('/api/catalogo');
    assert.ok(panel.datos.some(x => x.id === p.id && x.en_web === false), 'recepción sí la ve');
    // Renovar en línea con la sesión de Mi cuenta
    const c = await ctx.crearClienta({ conMembresia: true });
    const web = ctx.cliente();
    await ctx.entrarMiCuenta(web, c.dni);
    const r = await web.post('/api/publico/mi-cuenta/renovar', { cliente_id: c.id, plan_id: p.id, clave: `k${Date.now()}`, token: 'tok_prueba' });
    assert.equal(r.status, 400, JSON.stringify(r.datos));
    assert.match(r.datos.error, /ya no está disponible/);
    // Se vuelve a mostrar
    assert.equal((await admin.put(`/api/catalogo/${p.id}`, { en_web: true })).status, 200);
    assert.ok((await planesWeb()).some(x => x.id === p.id));
  });

  it('recomendada: una sola a la vez y la web la destaca; sin ninguna vuelve a la más elegida', async () => {
    const a = await crearPlan({ recomendada: true });
    const b = await crearPlan();
    assert.equal((await admin.put(`/api/catalogo/${b.id}`, { recomendada: true })).status, 200);
    const [filas] = await ctx.pool.query('SELECT id FROM membresias WHERE recomendada = 1');
    assert.deepEqual(filas.map(f => f.id), [b.id], 'al marcar otra, la anterior deja de serlo');
    const web = await planesWeb();
    assert.equal(web.find(x => x.id === b.id).recomendada, true);
    assert.equal(web.some(x => x.mas_elegida), false, 'con una elegida en el panel no se calcula la más elegida');
    assert.equal(web.find(x => x.id === a.id).recomendada, undefined);
    // Pasarla a "solo en el local" le quita la recomendación
    assert.equal((await admin.put(`/api/catalogo/${b.id}`, { en_web: false })).status, 200);
    const [[x]] = await ctx.pool.query('SELECT recomendada FROM membresias WHERE id = ?', [b.id]);
    assert.equal(Number(x.recomendada), 0);
    // No se puede recomendar una que no se ve en la web
    const mal = await admin.put(`/api/catalogo/${b.id}`, { recomendada: true, en_web: false });
    assert.equal(mal.status, 400);
  });
});
