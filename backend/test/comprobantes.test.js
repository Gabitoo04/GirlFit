// Configuración → Comprobantes: serie de la nota de venta y boletas electrónicas desde el panel (no solo el .env).
// Sirve para instalar el sistema en otro gimnasio sin tocar el código.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');
const facturacion = require('../src/services/facturacion');

let ctx, admin, web;
before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  web = ctx.cliente();
});
after(() => ctx.cerrar());

const hoy = () => require('../src/utils/constantes').fechaLocal();
const apagadas = { modo: 'desactivado', desde: '', serie_boleta: 'B001', serie_nota: 'BC01', primer_numero: 1, igv: 18 };

describe('Comprobantes configurables', () => {
  it('sin guardar nada: nota de venta NV y boletas según el .env', async () => {
    assert.equal((await web.get('/api/comprobantes')).status, 401, 'sin sesión');
    const r = await admin.get('/api/comprobantes');
    assert.equal(r.status, 200);
    assert.equal(r.datos.nota_serie, 'NV');
    assert.equal(r.datos.boleta.serie_boleta, process.env.FACTURACION_SERIE_BOLETA || 'B001');
  });

  it('valida la serie de la nota y los datos de las boletas', async () => {
    for (const nota_serie of ['', '1NV', 'NOTAS', 'N-V']) {
      assert.equal((await admin.put('/api/comprobantes', { nota_serie, boleta: apagadas })).status, 400, `serie "${nota_serie}"`);
    }
    const mal = (boleta, motivo) => admin.put('/api/comprobantes', { nota_serie: 'NV', boleta: { ...apagadas, ...boleta } })
      .then(r => assert.equal(r.status, 400, motivo));
    await mal({ modo: 'siempre' }, 'modo inventado');
    await mal({ modo: 'pruebas', desde: '' }, 'sin fecha desde');
    await mal({ modo: 'pruebas', desde: hoy(), serie_boleta: 'F001' }, 'serie de boleta que no empieza con B');
    await mal({ modo: 'pruebas', desde: hoy(), serie_nota: 'B001' }, 'boleta y nota de crédito con la misma serie');
    await mal({ igv: 10 }, 'IGV que no es 18 ni 0');
    await mal({ primer_numero: 0 }, 'primer número 0');
  });

  it('la serie guardada se usa en las notas de venta nuevas y queda en la bitácora', async () => {
    const r = await admin.put('/api/comprobantes', { nota_serie: 'gf1', boleta: apagadas });
    assert.equal(r.status, 200);
    assert.equal(r.datos.nota_serie, 'GF1', 'se guarda en mayúsculas');
    const cli = await ctx.crearClienta();
    const pago = await require('../src/repositories/pagoRepository').create({ cliente_id: cli.id, concepto: 'Prueba de serie', monto: 10, metodo_pago: 'Efectivo', estado: 'Pagado', fecha_pago: new Date() });
    assert.match(pago.comprobante, /^GF1-\d{6}$/);
    const [[b]] = await ctx.pool.query("SELECT descripcion FROM bitacora WHERE descripcion LIKE 'Actualizó los comprobantes%' ORDER BY id DESC LIMIT 1");
    assert.match(b.descripcion, /nota de venta GF1-, boletas electrónicas apagadas/);
    await admin.put('/api/comprobantes', { nota_serie: 'NV', boleta: apagadas });
  });

  it('lo guardado en el panel manda sobre el .env en la facturación electrónica', async () => {
    const antes = process.env.FACTURACION_MODO;
    process.env.FACTURACION_MODO = 'produccion';
    try {
      assert.equal(facturacion.config().modo, 'desactivado', 'el panel la dejó apagada');
      const r = await admin.put('/api/comprobantes', { nota_serie: 'NV', boleta: { modo: 'pruebas', desde: hoy(), serie_boleta: 'b002', serie_nota: 'bc02', primer_numero: 500, igv: 0 } });
      assert.equal(r.status, 200);
      const c = facturacion.config();
      assert.deepEqual([c.modo, c.serie_boleta, c.serie_nota, c.primer_numero, c.igv, c.origen], ['pruebas', 'B002', 'BC02', 500, 0, 'panel']);
      const g = (await admin.get('/api/comprobantes')).datos.boleta;
      assert.equal(g.serie_boleta, 'B002');
    } finally {
      if (antes === undefined) delete process.env.FACTURACION_MODO; else process.env.FACTURACION_MODO = antes;
      await admin.put('/api/comprobantes', { nota_serie: 'NV', boleta: apagadas });
    }
  });
});
