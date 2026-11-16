// Rutinas propias: la socia arma las suyas en la app (desde cero o con una plantilla del gimnasio), aparte de la
// rutina de su entrenadora. Solo ve y cambia las de sus cuentas; eliminar es borrado lógico.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx, plantillaId;
const URL = '/api/publico/mi-cuenta/rutinas-propias';
const dias = [
  { diaSemana: 3, musculos: [{ nombre: 'Glúteos', ejercicios: ['Hip thrust con barra', 'Peso muerto rumano'] }] },
  { diaSemana: 1, musculos: [{ nombre: 'Pecho', ejercicios: ['Press de banca con barra'] }, { nombre: 'Tríceps', ejercicios: [] }] }
];

function app(token) {
  const pedir = async (metodo, url, cuerpo) => {
    const r = await fetch(ctx.base + url, {
      method: metodo,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo)
    });
    return { status: r.status, datos: await r.json().catch(() => ({})) };
  };
  return { get: (u) => pedir('GET', u), post: (u, c) => pedir('POST', u, c ?? {}) };
}

async function socia() {
  const c = await ctx.crearClienta({ conMembresia: true });
  const r = await ctx.entrarMiCuenta(ctx.cliente(), c.dni, { app: true });
  assert.equal(r.status, 200, JSON.stringify(r.datos));
  return { ...c, celu: app(r.datos.token) };
}

before(async () => {
  ctx = await iniciar();
  const [r] = await ctx.pool.query(
    "INSERT INTO rutinas (nombre, dias_semana, grupos_musculares, ejercicios, estado) VALUES ('Plantilla app', 'Martes', 'Espalda', ?, 'Activa')",
    [JSON.stringify([{ diaSemana: 2, musculos: [{ nombre: 'Espalda', ejercicios: ['Remo con mancuerna'] }] }])]);
  plantillaId = r.insertId;
});
after(() => ctx.cerrar());

describe('Rutinas propias de la socia', () => {
  it('ve el catálogo de ejercicios y las plantillas del gimnasio', async () => {
    const cat = await app().get('/api/publico/ejercicios/catalogo');
    assert.equal(cat.status, 200);
    assert.ok(cat.datos.length > 100 && cat.datos[0].nombre && cat.datos[0].musculo);
    assert.ok(cat.datos[0].foto, 'los que tienen foto van primero');

    const s = await socia();
    const p = await s.celu.get(`${URL}/plantillas`);
    assert.equal(p.status, 200, JSON.stringify(p.datos));
    const mia = p.datos.find(x => x.id === plantillaId);
    assert.ok(mia, 'aparece la plantilla activa');
    assert.equal(mia.dias[0].dia, 'Martes');
    assert.equal((await app().get(`${URL}/plantillas`)).status, 401, 'sin sesión no responde');
  });

  it('crea, edita y elimina (borrado lógico) su rutina; los días quedan ordenados y sin grupos vacíos', async () => {
    const s = await socia();
    const c = await s.celu.post(URL, { cliente_id: s.id, nombre: '  Mi pierna  ', dias, plantilla_id: plantillaId });
    assert.equal(c.status, 200, JSON.stringify(c.datos));
    let lista = (await s.celu.get(`${URL}?cliente=${s.id}`)).datos;
    assert.equal(lista.length, 1);
    assert.equal(lista[0].nombre, 'Mi pierna');
    assert.deepEqual(lista[0].dias.map(d => d.dia), ['Lunes', 'Miércoles']);
    assert.deepEqual(lista[0].dias[0].musculos.map(m => m.nombre), ['Pecho'], 'el grupo sin ejercicios se quita');
    assert.equal(lista[0].plantilla_id, plantillaId);

    const g = await s.celu.post(`${URL}/${c.datos.id}`, { cliente_id: s.id, nombre: 'Pierna fuerte', dias: [dias[0]] });
    assert.equal(g.status, 200, JSON.stringify(g.datos));
    lista = (await s.celu.get(`${URL}?cliente=${s.id}`)).datos;
    assert.deepEqual([lista[0].nombre, lista[0].dias.length], ['Pierna fuerte', 1]);

    assert.equal((await s.celu.post(`${URL}/${c.datos.id}/eliminar`, { cliente_id: s.id })).status, 200);
    assert.equal((await s.celu.get(`${URL}?cliente=${s.id}`)).datos.length, 0);
    const [[fila]] = await ctx.pool.query('SELECT estado FROM rutinas_propias WHERE id = ?', [c.datos.id]);
    assert.equal(fila.estado, 'Eliminada', 'no se borra de la base');
  });

  it('revisa los datos: nombre, días válidos y al menos un ejercicio', async () => {
    const s = await socia();
    const mal = async (cuerpo) => (await s.celu.post(URL, { cliente_id: s.id, ...cuerpo })).status;
    assert.equal(await mal({ nombre: '', dias }), 400);
    assert.equal(await mal({ nombre: 'Sin días', dias: [] }), 400);
    assert.equal(await mal({ nombre: 'Día 8', dias: [{ diaSemana: 8, musculos: dias[0].musculos }] }), 400);
    assert.equal(await mal({ nombre: 'Repetido', dias: [dias[0], dias[0]] }), 400);
    assert.equal(await mal({ nombre: 'Vacío', dias: [{ diaSemana: 1, musculos: [{ nombre: 'Pecho', ejercicios: [] }] }] }), 400);
  });

  it('nadie ve ni cambia las rutinas de otra socia', async () => {
    const duena = await socia();
    const otra = await socia();
    const c = await duena.celu.post(URL, { cliente_id: duena.id, nombre: 'Privada', dias });
    assert.equal(c.status, 200);
    assert.equal((await otra.celu.get(`${URL}?cliente=${duena.id}`)).status, 401);
    assert.equal((await otra.celu.post(`${URL}/${c.datos.id}`, { cliente_id: otra.id, nombre: 'Robada', dias })).status, 404);
    assert.equal((await otra.celu.post(`${URL}/${c.datos.id}/eliminar`, { cliente_id: otra.id })).status, 404);
    assert.equal((await duena.celu.get(`${URL}?cliente=${duena.id}`)).datos[0].nombre, 'Privada');
  });

  it('tiene un tope de rutinas activas', async () => {
    const s = await socia();
    for (let i = 0; i < 10; i++) assert.equal((await s.celu.post(URL, { cliente_id: s.id, nombre: `Rutina ${i}`, dias })).status, 200);
    const once = await s.celu.post(URL, { cliente_id: s.id, nombre: 'Una más', dias });
    assert.equal(once.status, 400);
    assert.match(once.datos.error, /hasta 10/);
  });
});
