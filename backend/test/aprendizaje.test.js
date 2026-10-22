// La cámara aprende con el uso: patrones "aprendidos" además de los del registro, sin que la BD crezca
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx;
const clientas = [];
const aprendizaje = () => require('../src/services/facial/aprendizaje');
const modelo = () => require('../src/services/facial').nombreModelo();
const descriptor = () => Float32Array.from({ length: 512 }, () => Math.random() - 0.5);
const contar = async (id, origen) =>
  (await ctx.pool.query('SELECT COUNT(*) AS n FROM patrones_faciales WHERE cliente_id = ? AND origen = ?', [id, origen]))[0][0].n;
async function nueva() {
  const c = await ctx.crearClienta();
  clientas.push(c.id);
  return c;
}

before(async () => { ctx = await iniciar(); });
after(async () => {
  try {
    if (clientas.length) {
      await ctx.pool.query('DELETE FROM patrones_faciales WHERE cliente_id IN (?)', [clientas]);
      await ctx.pool.query('DELETE FROM clientes_membresias WHERE cliente_id IN (?)', [clientas]);
      await ctx.pool.query('DELETE FROM clientes WHERE id IN (?)', [clientas]);
    }
  } finally {
    await ctx.cerrar();
  }
});

describe('Aprendizaje de la cámara', () => {
  it('solo aprende si está muy segura (parecido y diferencia con otras personas)', async () => {
    const c = await nueva();
    assert.equal(await aprendizaje().aprender(c.id, descriptor(), { similitud: 0.42, margen: 0.30 }), false, 'parecido bajo');
    assert.equal(await aprendizaje().aprender(c.id, descriptor(), { similitud: 0.60, margen: 0.10 }), false, 'se parece a otra persona');
    assert.equal(await contar(c.id, 'aprendido'), 0);
  });

  it('guarda como máximo un patrón por persona al día', async () => {
    const c = await nueva();
    assert.equal(await aprendizaje().aprender(c.id, descriptor(), { similitud: 0.50, margen: 0.30 }), true);
    assert.equal(await aprendizaje().aprender(c.id, descriptor(), { similitud: 0.70, margen: 0.40 }), false);
    assert.equal(await contar(c.id, 'aprendido'), 1);
  });

  it('se queda con los 5 más recientes y nunca toca los del registro', async () => {
    const c = await nueva();
    for (let i = 0; i < 2; i++) {
      await ctx.pool.query("INSERT INTO patrones_faciales (cliente_id, modelo, origen, descriptor_json) VALUES (?, ?, 'registro', ?)",
        [c.id, modelo(), JSON.stringify(Array.from(descriptor()))]);
    }
    for (let dias = 1; dias <= 6; dias++) {
      await ctx.pool.query(
        "INSERT INTO patrones_faciales (cliente_id, modelo, origen, descriptor_json, fecha_registro) VALUES (?, ?, 'aprendido', ?, NOW() - INTERVAL ? DAY)",
        [c.id, modelo(), JSON.stringify(Array.from(descriptor())), dias]);
    }
    assert.equal(await aprendizaje().aprender(c.id, descriptor(), { similitud: 0.55, margen: 0.35 }), true);
    assert.equal(await contar(c.id, 'aprendido'), aprendizaje().MAX_APRENDIDOS);
    assert.equal(await contar(c.id, 'registro'), 2, 'los del registro siguen');
    const [[{ hoy }]] = await ctx.pool.query(
      "SELECT COUNT(*) AS hoy FROM patrones_faciales WHERE cliente_id = ? AND origen = 'aprendido' AND DATE(fecha_registro) = CURDATE()", [c.id]);
    assert.equal(hoy, 1, 'el nuevo reemplazó a los más antiguos');
  });

  it('borrar los datos biométricos borra también los aprendidos', async () => {
    const c = await nueva();
    await aprendizaje().aprender(c.id, descriptor(), { similitud: 0.50, margen: 0.30 });
    assert.equal(await contar(c.id, 'aprendido'), 1);
    await require('../src/services/biometriaService').borrarPatrones(c.id);
    assert.equal(await contar(c.id, 'aprendido'), 0);
  });
});
