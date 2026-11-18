// La cámara aprende con el uso: patrones "aprendidos" además de los del registro, sin que la BD crezca
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');
const { aBinario } = require('../src/services/facial/descriptor');

let ctx;
const clientas = [];
const aprendizaje = () => require('../src/services/facial/aprendizaje');
const modelo = () => require('../src/services/facial').nombreModelo();
const descriptor = () => Float32Array.from({ length: 512 }, () => Math.random() - 0.5);
const contar = async (id, origen) =>
  (await ctx.pool.query('SELECT COUNT(*) AS n FROM patrones_faciales WHERE cliente_id = ? AND origen = ?', [id, origen]))[0][0].n;
async function nueva({ consentimiento = true } = {}) {
  const c = await ctx.crearClienta();
  clientas.push(c.id);
  if (consentimiento) await ctx.pool.query('UPDATE clientes SET consentimiento_biometrico = 1 WHERE id = ?', [c.id]);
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
      await ctx.pool.query("INSERT INTO patrones_faciales (cliente_id, modelo, origen, descriptor) VALUES (?, ?, 'registro', ?)",
        [c.id, modelo(), aBinario(descriptor())]);
    }
    for (let dias = 1; dias <= 6; dias++) {
      await ctx.pool.query(
        "INSERT INTO patrones_faciales (cliente_id, modelo, origen, descriptor, fecha_registro) VALUES (?, ?, 'aprendido', ?, NOW() - INTERVAL ? DAY)",
        [c.id, modelo(), aBinario(descriptor()), dias]);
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

describe('Sin consentimiento la cámara no aprende', () => {
  const SEGURO = { similitud: 0.9, margen: 0.5 };
  it('clienta sin consentimiento o eliminada: no se guarda ningún patrón', async () => {
    const sin = await nueva({ consentimiento: false });
    assert.equal(await aprendizaje().aprender(sin.id, descriptor(), SEGURO), false);
    assert.equal(await contar(sin.id, 'aprendido'), 0);
    const eliminada = await nueva();
    await ctx.pool.query("UPDATE clientes SET estado = 'Eliminado' WHERE id = ?", [eliminada.id]);
    assert.equal(await aprendizaje().aprender(eliminada.id, descriptor(), SEGURO), false);
    assert.equal(await contar(eliminada.id, 'aprendido'), 0);
  });

  it('si revoca justo mientras la cámara aprende, no queda ningún patrón', async () => {
    const c = await nueva();
    const consentimiento = require('../src/services/consentimientoService');
    const [aprendio] = await Promise.all([
      aprendizaje().aprender(c.id, descriptor(), SEGURO),
      consentimiento.revocar(c.id, 'prueba', { interno: true })
    ]);
    assert.equal(await contar(c.id, 'aprendido'), 0, `aprendió=${aprendio}, pero no debe quedar nada`);
  });

  it('la galería no queda "al día" si se invalidó mientras se cargaba', async () => {
    const galeria = require('../src/services/facial/galeria');
    const c = await nueva();
    const v = descriptor();
    galeria.invalidar();
    const cargando = galeria.obtener();
    // p. ej., se registra su rostro en medio de la carga
    await ctx.pool.query('INSERT INTO patrones_faciales (cliente_id, modelo, descriptor) VALUES (?, ?, ?)', [c.id, modelo(), aBinario(v)]);
    galeria.invalidar(c.id);
    await cargando;
    const r = await galeria.identificar(v);
    assert.equal(r.cliente_id, c.id, 'se reconoce aunque se registró durante la carga');
  });

  it('galería: recarga solo a la clienta que cambió y saca a quien revoca', async () => {
    const galeria = require('../src/services/facial/galeria');
    const consentimiento = require('../src/services/consentimientoService');
    const [a, b] = [await nueva(), await nueva()];
    const [va, vb] = [descriptor(), descriptor()];
    await ctx.pool.query('INSERT INTO patrones_faciales (cliente_id, modelo, descriptor) VALUES (?, ?, ?), (?, ?, ?)',
      [a.id, modelo(), aBinario(va), b.id, modelo(), aBinario(vb)]);
    galeria.invalidar();
    const antes = await galeria.obtener();
    assert.ok(antes.clientas.has(a.id) && antes.clientas.has(b.id));
    // Aprende un patrón de A: solo se recarga A (B queda con el mismo objeto en memoria)
    await ctx.pool.query("INSERT INTO patrones_faciales (cliente_id, modelo, origen, descriptor) VALUES (?, ?, 'aprendido', ?)", [a.id, modelo(), aBinario(descriptor())]);
    galeria.invalidar(a.id);
    const despues = await galeria.obtener();
    assert.equal(despues.cargadoEn, antes.cargadoEn, 'no fue una recarga completa');
    assert.equal(despues.clientas.get(a.id).n, 2);
    assert.equal(despues.clientas.get(b.id), antes.clientas.get(b.id));
    // Revoca A: sale de la galería
    await consentimiento.revocar(a.id, 'prueba', { interno: true });
    assert.ok(!(await galeria.obtener()).clientas.has(a.id));
    assert.notEqual((await galeria.identificar(va))?.cliente_id, a.id);
  });

  it('galería: la mejor y la segunda en una pasada dan lo mismo que buscar dos veces', async () => {
    const galeria = require('../src/services/facial/galeria');
    for (let i = 0; i < 5; i++) {
      const v = descriptor();
      const { mejor, segunda } = await galeria.identificarConSegunda(v);
      const m = await galeria.identificar(v);
      assert.equal(mejor?.cliente_id, m?.cliente_id);
      assert.equal(mejor?.similitud, m?.similitud);
      if (m) {
        const s = await galeria.identificar(v, m.cliente_id);
        assert.equal(segunda?.cliente_id, s?.cliente_id);
        assert.equal(segunda?.similitud, s?.similitud);
      }
    }
  });
});
