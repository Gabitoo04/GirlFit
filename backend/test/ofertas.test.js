// Precios de oferta en planes y productos: se cobran mientras estén vigentes, en el sistema y en la web.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
// Número de operación del comprobante de Yape/Plin (obligatorio en recepción y distinto en cada pago)
const op = () => String(Math.floor(1e7 + Math.random() * 9e7));
const { iniciar } = require('./helpers/entorno');

let ctx, admin, plan, producto;
const dia = async (sql) => (await ctx.pool.query(`SELECT DATE_FORMAT(${sql}, '%Y-%m-%d') d`))[0][0].d;

before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  [[plan]] = await ctx.pool.query("SELECT id, nombre, precio FROM membresias WHERE estado = 'Activo' AND duracion_dias = 30 ORDER BY precio DESC LIMIT 1");
  [[producto]] = await ctx.pool.query("SELECT id, precio FROM productos WHERE nombre = 'Proteína de prueba'");
});
after(async () => {
  await ctx.pool.query('UPDATE membresias SET precio_oferta = NULL, oferta_hasta = NULL WHERE id = ?', [plan.id]);
  await ctx.pool.query('UPDATE productos SET precio_oferta = NULL, oferta_hasta = NULL WHERE id = ?', [producto.id]);
  await ctx.cerrar();
});

describe('Validación', () => {
  it('la oferta debe ser mayor a 0 y menor que el precio', async () => {
    assert.equal((await admin.put(`/api/catalogo/${plan.id}`, { precio_oferta: Number(plan.precio) + 1 })).status, 400);
    assert.equal((await admin.put(`/api/catalogo/${plan.id}`, { precio_oferta: -5 })).status, 400);
    assert.equal((await admin.put(`/api/productos/${producto.id}`, { precio_oferta: Number(producto.precio) })).status, 400);
    assert.equal((await admin.put(`/api/productos/${producto.id}`, { oferta_hasta: 'mañana' })).status, 400);
  });
});

describe('Planes en oferta', () => {
  it('renovación e inscripción cobran la oferta vigente; la web la muestra con el precio normal', async () => {
    const oferta = Math.round(Number(plan.precio) * 0.8 * 100) / 100;
    const hasta = await dia('CURDATE() + INTERVAL 5 DAY');
    assert.equal((await admin.put(`/api/catalogo/${plan.id}`, { precio_oferta: oferta, oferta_hasta: hasta })).status, 200);

    const c = await ctx.crearClienta();
    const r = await admin.post('/api/membresias/renovar', { cliente_id: c.id, plan_id: plan.id, metodo_pago: 'Efectivo' });
    const [[pago]] = await ctx.pool.query('SELECT monto FROM pagos WHERE id = ?', [r.datos.pago_id]);
    assert.equal(Number(pago.monto), oferta);

    const dni = String(77100000 + Math.floor(Math.random() * 99999));
    const ins = await admin.post('/api/inscripcion', { acepta_terminos: true, fecha_nacimiento: '1995-05-05',  documento: dni, nombre: 'Socia Oferta', membresia_tipo: plan.nombre, metodo_pago: 'Yape', operacion: op() });
    const [[p2]] = await ctx.pool.query('SELECT monto FROM pagos WHERE cliente_id = ?', [ins.datos.cliente_id]);
    assert.equal(Number(p2.monto), oferta);

    const web = await ctx.cliente().get('/api/publico/planes');
    const enWeb = web.datos.find(x => x.id === plan.id);
    assert.equal(enWeb.precio, oferta);
    assert.equal(enWeb.precio_normal, Number(plan.precio));
    assert.equal(enWeb.oferta_hasta, `${hasta} 23:59`, 'una fecha sola vale hasta el final del día');
    assert.equal(enWeb.precio_oferta, undefined);
  });

  it('una oferta vencida ya no se cobra', async () => {
    // Ya no se puede guardar una oferta que terminó ayer: se simula una que se venció sola
    assert.equal((await admin.put(`/api/catalogo/${plan.id}`, { precio_oferta: 1, oferta_hasta: await dia('CURDATE() - INTERVAL 1 DAY') })).status, 400);
    await ctx.pool.query('UPDATE membresias SET precio_oferta = 1, oferta_hasta = NOW() - INTERVAL 1 DAY WHERE id = ?', [plan.id]);
    const c = await ctx.crearClienta();
    const r = await admin.post('/api/membresias/renovar', { cliente_id: c.id, plan_id: plan.id, metodo_pago: 'Efectivo' });
    const [[pago]] = await ctx.pool.query('SELECT monto FROM pagos WHERE id = ?', [r.datos.pago_id]);
    assert.equal(Number(pago.monto), Number(plan.precio));
    const cat = await admin.get('/api/catalogo');
    assert.equal(cat.datos.find(x => x.id === plan.id).en_oferta, false);
  });
});

describe('Productos en oferta', () => {
  it('la venta cobra la oferta y la tienda web la publica', async () => {
    const oferta = Math.round(Number(producto.precio) * 0.5 * 100) / 100;
    assert.equal((await admin.put(`/api/productos/${producto.id}`, { precio_oferta: oferta, oferta_hasta: '' })).status, 200);
    const c = await ctx.crearClienta();
    const v = await admin.post('/api/ventas', { cliente_id: c.id, carrito: [{ id: producto.id, cantidad: 2 }], metodo_pago: 'Efectivo' });
    assert.equal(v.datos.total, oferta * 2);
    const lista = await admin.get('/api/productos');
    const p = lista.datos.find(x => x.id === producto.id);
    assert.equal(p.en_oferta, true);
    assert.equal(Number(p.precio_vigente), oferta);
    const web = (await ctx.cliente().get('/api/publico/productos')).datos.find(x => x.id === producto.id);
    assert.equal(web.precio, oferta);
    assert.equal(web.precio_normal, Number(producto.precio));
  });
});

describe('Ofertas por horas (fecha y hora de fin)', () => {
  const enMin = async (m) => (await ctx.pool.query(`SELECT DATE_FORMAT(NOW() + INTERVAL ${Number(m)} MINUTE, '%Y-%m-%dT%H:%i') d`))[0][0].d;
  const guardada = async (id) => (await ctx.pool.query("SELECT DATE_FORMAT(oferta_hasta, '%Y-%m-%d %H:%i') d FROM productos WHERE id = ?", [id]))[0][0].d;

  it('no deja poner una fecha u hora que ya pasó ni más de 1 año; una de 3 horas se guarda con su hora exacta', async () => {
    const oferta = Math.round(Number(producto.precio) * 0.5 * 100) / 100;
    for (const malo of [await dia('CURDATE() - INTERVAL 1 DAY'), await enMin(-10), await enMin(366 * 24 * 60)]) {
      const r = await admin.put(`/api/productos/${producto.id}`, { precio_oferta: oferta, oferta_hasta: malo });
      assert.equal(r.status, 400, `${malo}: ${JSON.stringify(r.datos)}`);
    }
    const tres = await enMin(180);
    assert.equal((await admin.put(`/api/productos/${producto.id}`, { precio_oferta: oferta, oferta_hasta: tres })).status, 200);
    assert.equal(await guardada(producto.id), tres.replace('T', ' '), 'se guarda la hora tal cual (hora de Perú, sin correrse)');
    const p = (await admin.get('/api/productos')).datos.find(x => x.id === producto.id);
    assert.equal(p.oferta_hasta, tres.replace('T', ' '));
    assert.equal(p.en_oferta, true);
    const web = (await ctx.cliente().get('/api/publico/productos')).datos.find(x => x.id === producto.id);
    assert.equal(web.oferta_hasta, tres.replace('T', ' '));
  });

  it('pasada la hora, deja de cobrarse; y el producto se puede seguir editando sin tocar la oferta', async () => {
    const oferta = Math.round(Number(producto.precio) * 0.5 * 100) / 100;
    await ctx.pool.query('UPDATE productos SET precio_oferta = ?, oferta_hasta = NOW() - INTERVAL 1 MINUTE WHERE id = ?', [oferta, producto.id]);
    const p = (await admin.get('/api/productos')).datos.find(x => x.id === producto.id);
    assert.equal(p.en_oferta, false);
    assert.equal(Number(p.precio_vigente), Number(producto.precio));
    // El panel reenvía la misma fecha al guardar otra cosa: se acepta
    const r = await admin.put(`/api/productos/${producto.id}`, { descripcion: 'Editada', precio_oferta: oferta, oferta_hasta: p.oferta_hasta.replace(' ', 'T') });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
  });
});

describe('Fin de oferta en tiempo real', () => {
  it('cuando termina una oferta se avisa a las pantallas abiertas (sin recargar)', async () => {
    const web = require('../src/sockets/web');
    const vigilante = require('../src/services/finOfertasService');
    const original = web.avisarWeb;
    const avisos = [];
    web.avisarWeb = (areas) => avisos.push(areas);
    try {
      const oferta = Math.round(Number(producto.precio) * 0.5 * 100) / 100;
      // Termina en ~3 s: vale hasta el minuto de oferta_hasta incluido, o sea hasta oferta_hasta + 1 minuto
      await ctx.pool.query('UPDATE productos SET precio_oferta = ?, oferta_hasta = NOW() - INTERVAL 57 SECOND WHERE id = ?', [oferta, producto.id]);
      await ctx.pool.query('UPDATE membresias SET precio_oferta = NULL, oferta_hasta = NULL WHERE precio_oferta IS NOT NULL');
      await ctx.pool.query('UPDATE productos SET precio_oferta = NULL, oferta_hasta = NULL WHERE precio_oferta IS NOT NULL AND id <> ?', [producto.id]);
      const fin = await vigilante.proximoFin();
      assert.ok(fin.productos >= 0 && fin.productos <= 4, JSON.stringify(fin));
      assert.equal(fin.planes, null);
      vigilante.iniciar();
      const limite = Date.now() + 10000;
      while (!avisos.length && Date.now() < limite) await new Promise(r => setTimeout(r, 200));
      assert.deepEqual(avisos[0], ['productos', 'portada'], 'avisa a productos (panel, tienda web y app) y al carrusel');
      const p = (await admin.get('/api/productos')).datos.find(x => x.id === producto.id);
      assert.equal(p.en_oferta, false, 'en ese momento ya cobra el precio normal');
    } finally {
      vigilante.detener();
      web.avisarWeb = original;
    }
  });
});
