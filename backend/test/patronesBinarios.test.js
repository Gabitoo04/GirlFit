// M11: los patrones faciales se guardan en binario (Float32, 2 KB) en vez de texto JSON. Se revisa que se lean
// igual, que la migración convierta los antiguos sin perder ninguno bueno y que la cámara siga reconociendo.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { iniciar } = require('./helpers/entorno');
const { aBinario, deBinario } = require('../src/services/facial/descriptor');

const migracion = require(path.join(__dirname, '../../documentacion/migraciones/2026-11-04_patrones_binarios.js'));
const tabla = `prueba_patrones_${Date.now()}`;
let ctx;

// Vector como los de ArcFace: 512 números, largo 1
const rostro = () => {
  const v = Array.from({ length: 512 }, () => Math.random() - 0.5);
  const n = Math.hypot(...v);
  return v.map(x => x / n);
};

before(async () => { ctx = await iniciar(); });
after(async () => {
  try { await ctx.pool.query(`DROP TABLE IF EXISTS ${tabla}`); } finally { await ctx.cerrar(); }
});

describe('Patrones faciales en binario', () => {
  it('se guarda en 2 KB y se lee igual (Float32)', () => {
    const v = rostro();
    const b = aBinario(v);
    assert.equal(b.length, 2048);
    assert.deepEqual(Array.from(deBinario(b)), Array.from(Float32Array.from(v)));
    assert.ok(b.length < JSON.stringify(v).length / 3, 'ocupa menos de un tercio que el texto');
    assert.equal(deBinario(Buffer.alloc(0)), null);
    assert.equal(deBinario(Buffer.alloc(7)), null, 'largo que no es de Float32');
    assert.equal(deBinario(null), null);
  });

  it('la migración convierte los antiguos, borra los ilegibles y se puede volver a correr', async () => {
    await ctx.pool.query(`CREATE TABLE ${tabla} (id INT AUTO_INCREMENT PRIMARY KEY, cliente_id INT NOT NULL,
      modelo VARCHAR(50) NOT NULL, origen VARCHAR(10) NOT NULL DEFAULT 'registro', descriptor_json TEXT NOT NULL)`);
    const buenos = [rostro(), rostro()];
    for (const v of buenos) await ctx.pool.query(`INSERT INTO ${tabla} (cliente_id, modelo, descriptor_json) VALUES (1, 'arcface_mbf', ?)`, [JSON.stringify(v)]);
    await ctx.pool.query(`INSERT INTO ${tabla} (cliente_id, modelo, descriptor_json) VALUES (1, 'arcface_mbf', 'no es json'), (1, 'arcface_mbf', '[]')`);

    const conn = await ctx.pool.getConnection();
    try {
      await migracion(conn, tabla);
      await migracion(conn, tabla); // segunda vez: no hace nada
    } finally { conn.release(); }

    const [columnas] = await ctx.pool.query(`SHOW COLUMNS FROM ${tabla}`);
    assert.deepEqual(columnas.map(c => c.Field), ['id', 'cliente_id', 'modelo', 'origen', 'descriptor']);
    const [filas] = await ctx.pool.query(`SELECT descriptor FROM ${tabla} ORDER BY id`);
    assert.equal(filas.length, 2, 'los dos ilegibles se borraron');
    filas.forEach((f, i) => assert.deepEqual(Array.from(deBinario(f.descriptor)), Array.from(Float32Array.from(buenos[i]))));
  });

  // Desde Clientes (agregar rostro) y desde Inscripción: queda en binario y la cámara la reconoce
  async function revisar(clienteId, v) {
    const [filas] = await ctx.pool.query('SELECT LENGTH(descriptor) AS bytes FROM patrones_faciales WHERE cliente_id = ?', [clienteId]);
    assert.deepEqual(filas.map(f => f.bytes), [2048]);
    const galeria = require('../src/services/facial/galeria');
    galeria.invalidar();
    const r = await galeria.identificar(Float32Array.from(v));
    assert.equal(r.cliente_id, clienteId);
    assert.ok(r.similitud > 0.999, `similitud ${r.similitud}`);
    await ctx.pool.query('DELETE FROM patrones_faciales WHERE cliente_id = ?', [clienteId]);
    galeria.invalidar();
  }

  it('registrado desde Clientes: se guarda en binario y la cámara la reconoce', async () => {
    const admin = await ctx.cliente().login('admin');
    const c = await ctx.crearClienta();
    await ctx.pool.query('UPDATE clientes SET consentimiento_biometrico = 1 WHERE id = ?', [c.id]);
    const v = rostro();
    const r = await admin.post(`/api/clientes/${c.id}/patrones`, { patrones: [v] });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    await revisar(c.id, v);
  });

  it('registrado en la Inscripción: se guarda en binario y la cámara la reconoce', async () => {
    const admin = await ctx.cliente().login('admin');
    const [[plan]] = await ctx.pool.query("SELECT nombre FROM membresias WHERE estado = 'Activo' LIMIT 1");
    const v = rostro();
    const r = await admin.post('/api/inscripcion', {
      acepta_terminos: true, acepta: true, fecha_nacimiento: '1995-05-05', documento: String(75000000 + Math.floor(Math.random() * 999999)),
      nombre: 'Clienta Rostro Binario', membresia_tipo: plan.nombre, metodo_pago: 'Efectivo', patrones_faciales: [v]
    });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    await revisar(r.datos.cliente_id, v);
  });
});
