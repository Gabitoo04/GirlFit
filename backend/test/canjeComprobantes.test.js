// Canje de la nota de venta por boleta o factura (a pedido de la clienta), con el proveedor simulado.
// Cada pago lleva su nota de venta; recepción la canjea por boleta (DNI) o factura (RUC) en Pagos.
const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');
const facturacion = require('../src/services/facturacion');
const simulado = require('../src/services/facturacion/simulado');

let ctx, admin;
const hoy = () => require('../src/utils/constantes').fechaLocal();
const CONFIG = { modo: 'pruebas', desde: '2020-01-01', serie_boleta: 'B001', serie_nota: 'BC01', primer_numero: 1, igv: 18,
  emision: 'a_pedido', facturas: true, serie_factura: 'F001', serie_nota_factura: 'FC01', dias_canje: 7 };
const configurar = (boleta = {}) => admin.put('/api/comprobantes', { nota_serie: 'NV', boleta: { ...CONFIG, ...boleta } });

before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  process.env.FACTURACION_PROVEEDOR = 'simulado';
  for (const k of ['FACTILIZA_TOKEN', 'APISPERU_TOKEN', 'DECOLECTA_TOKEN']) process.env[k] = '';
});
after(async () => {
  await configurar({ modo: 'desactivado' });
  delete process.env.FACTURACION_PROVEEDOR;
  return ctx.cerrar();
});
beforeEach(() => Object.assign(simulado.forzar, { fallos: 0, rechazo: false, enviadoSinRespuesta: false }));

async function pagoCobrado({ monto = 120, diasAtras = 0 } = {}) {
  const c = await ctx.crearClienta();
  const [r] = await ctx.pool.query(
    "INSERT INTO pagos (cliente_id, concepto, monto, metodo_pago, estado, comprobante, fecha_pago) VALUES (?, 'Membresía mensual', ?, 'Efectivo', 'Pagado', NULL, NOW() - INTERVAL ? DAY)",
    [c.id, monto, diasAtras]);
  await ctx.pool.query('UPDATE pagos SET comprobante = ? WHERE id = ?', [`NV-${String(r.insertId).padStart(6, '0')}`, r.insertId]);
  return { id: r.insertId, clienta: c };
}
const comprobantes = async (pagoId) => (await ctx.pool.query('SELECT * FROM comprobantes_electronicos WHERE pago_id = ? ORDER BY id', [pagoId]))[0];
const canjear = (id, datos) => admin.post(`/api/pagos/${id}/canjear`, datos);
const filaDe = async (id) => (await admin.get('/api/pagos?pagina=1&por_pagina=50')).datos.filas.find(f => f.id === id);

describe('Canje de la nota de venta', () => {
  it('con las boletas apagadas no se puede canjear', async () => {
    await configurar({ modo: 'desactivado' });
    const p = await pagoCobrado();
    const r = await canjear(p.id, { tipo: 'Boleta' });
    assert.equal(r.status, 400);
    assert.match(r.datos.error, /no están encendidas/);
    assert.equal((await filaDe(p.id)).canjeable, false);
  });

  it('a pedido: el pago queda solo con su nota de venta hasta que se canjea por boleta (a nombre de la clienta)', async () => {
    assert.equal((await configurar()).status, 200);
    const p = await pagoCobrado();
    await facturacion.procesar();
    assert.deepEqual(await comprobantes(p.id), [], 'a pedido no se emite sola');
    const fila = await filaDe(p.id);
    assert.equal(fila.canjeable, true);
    assert.equal(fila.electronico, null);

    const r = await canjear(p.id, { tipo: 'Boleta' });
    assert.equal(r.status, 201, JSON.stringify(r.datos));
    assert.match(r.datos.comprobante, /^B001-\d+$/);
    await facturacion.procesar();
    const [b] = await comprobantes(p.id);
    assert.deepEqual([b.tipo, b.cliente_documento, b.estado], ['Boleta', p.clienta.dni, 'Aceptado']);
    const despues = await filaDe(p.id);
    assert.equal(despues.electronico.comprobante, r.datos.comprobante);
    assert.equal(despues.canjeable, false);

    const otra = await canjear(p.id, { tipo: 'Factura', documento: '20512345678', nombre: 'Empresa SAC', direccion: 'Av. Real 123, Lima' });
    assert.equal(otra.status, 409, 'una nota se canjea una sola vez');
    assert.match(otra.datos.error, /ya se canjeó por la boleta/);
    const [[bit]] = await ctx.pool.query("SELECT descripcion FROM bitacora WHERE descripcion LIKE 'Canjeó la nota de venta%' ORDER BY id DESC LIMIT 1");
    assert.match(bit.descripcion, /por la boleta B001-/);
  });

  it('vista previa: muestra el comprobante como se enviará sin reservar el número ni emitir nada', async () => {
    const p = await pagoCobrado({ monto: 118 });
    const v = await admin.post(`/api/pagos/${p.id}/canjear/vista`, { tipo: 'Factura', documento: '20512345678', nombre: 'Empresa Prueba SAC', direccion: 'Calle Uno 123, Lima' });
    assert.equal(v.status, 200, JSON.stringify(v.datos));
    assert.deepEqual([v.datos.tipo, v.datos.serie, v.datos.cliente.tipo_documento, v.datos.cliente.nombre], ['Factura', 'F001', 'RUC', 'EMPRESA PRUEBA SAC']);
    assert.deepEqual([v.datos.base, v.datos.igv, v.datos.total, v.datos.igv_porcentaje], [100, 18, 118, 18]);
    assert.ok(v.datos.emisor.ruc && v.datos.nota_venta.startsWith('NV-'));
    assert.deepEqual(await comprobantes(p.id), [], 'la vista previa no reserva nada');
    assert.equal((await admin.post(`/api/pagos/${p.id}/canjear/vista`, { tipo: 'Factura', documento: '123' })).status, 400, 'valida igual que el canje');
    const r = await canjear(p.id, { tipo: 'Factura', documento: '20512345678', nombre: 'Empresa Prueba SAC', direccion: 'Calle Uno 123, Lima' });
    assert.equal(r.datos.comprobante, v.datos.comprobante, 'el número mostrado es el que se emite');
  });

  it('boleta a nombre de otra persona: pide su nombre y valida el documento', async () => {
    const p = await pagoCobrado();
    assert.equal((await canjear(p.id, { tipo: 'Boleta', documento: '12345678' })).status, 400, 'otro DNI sin nombre');
    assert.equal((await canjear(p.id, { tipo: 'Boleta', documento: '12-34', nombre: 'Rosa Pérez' })).status, 400);
    const r = await canjear(p.id, { tipo: 'Boleta', documento: '12345678', nombre: 'Rosa Pérez Díaz' });
    assert.equal(r.status, 201);
    assert.equal((await comprobantes(p.id))[0].cliente_nombre, 'Rosa Pérez Díaz');
  });

  it('factura: exige RUC, razón social y dirección fiscal; al anular el pago sale la nota de crédito en serie FC01', async () => {
    const p = await pagoCobrado({ monto: 236 });
    const base = { tipo: 'Factura', documento: '20512345678', nombre: 'Inversiones Sol SAC', direccion: 'Av. Balta 456, Chiclayo' };
    assert.equal((await canjear(p.id, { ...base, documento: '12345678' })).status, 400, 'DNI en vez de RUC');
    assert.equal((await canjear(p.id, { ...base, documento: '30512345678' })).status, 400, 'RUC inválido');
    assert.equal((await canjear(p.id, { ...base, direccion: '' })).status, 400, 'sin dirección fiscal');
    assert.equal((await canjear(p.id, { ...base, nombre: '' })).status, 400, 'sin razón social');
    const r = await canjear(p.id, base);
    assert.equal(r.status, 201, JSON.stringify(r.datos));
    assert.match(r.datos.comprobante, /^F001-\d+$/);
    await facturacion.procesar();
    const [f] = await comprobantes(p.id);
    assert.deepEqual([f.tipo, f.cliente_nombre, f.cliente_direccion, f.estado], ['Factura', 'INVERSIONES SOL SAC', 'Av. Balta 456, Chiclayo', 'Aceptado']);
    assert.equal(simulado.emitidos.get(`Factura|${r.datos.comprobante}`).cliente.tipo_documento, '6', 'tipo de documento SUNAT: RUC');

    const an = await admin.post(`/api/pagos/${p.id}/anular`, { pin: require('./helpers/pin')(), motivo: 'Cobro duplicado por error' });
    assert.equal(an.status, 200, JSON.stringify(an.datos));
    await facturacion.procesar();
    const [, nota] = await comprobantes(p.id);
    assert.deepEqual([nota.tipo, nota.serie, nota.modifica_id, nota.estado], ['Nota de crédito', 'FC01', f.id, 'Aceptado']);
  });

  it('sin facturas habilitadas (Nuevo RUS) solo se canjea por boleta', async () => {
    await configurar({ facturas: false });
    const p = await pagoCobrado();
    const r = await canjear(p.id, { tipo: 'Factura', documento: '20512345678', nombre: 'Empresa SAC', direccion: 'Av. Real 123, Lima' });
    assert.equal(r.status, 400);
    assert.match(r.datos.error, /facturas no están habilitadas/);
    await configurar();
  });

  it('solo pagos cobrados de hace hasta los días configurados y del mismo mes', async () => {
    await configurar({ dias_canje: 1 });
    const dia = Number(hoy().slice(8, 10));
    if (dia > 3) { // a inicios de mes el pago de hace 3 días es del mes pasado (otro aviso, igual se rechaza)
      const viejo = await pagoCobrado({ diasAtras: 3 });
      const r = await canjear(viejo.id, { tipo: 'Boleta' });
      assert.equal(r.status, 400);
      assert.match(r.datos.error, /hasta 1 día/);
    }
    const mesPasado = await pagoCobrado({ diasAtras: dia + 1 });
    const r2 = await canjear(mesPasado.id, { tipo: 'Boleta' });
    assert.equal(r2.status, 400);
    assert.match(r2.datos.error, /de este mes|hasta 1 día/);
    const p = await pagoCobrado();
    await ctx.pool.query("UPDATE pagos SET estado = 'Pendiente' WHERE id = ?", [p.id]);
    assert.equal((await canjear(p.id, { tipo: 'Boleta' })).status, 400, 'pago pendiente');
    await configurar();
  });

  it('emisión automática: cada pago cobrado lleva su boleta sin canjear', async () => {
    await configurar({ emision: 'automatica', desde: hoy() });
    const p = await pagoCobrado();
    for (let i = 0; i < 40; i++) { const r = await facturacion.procesar(); if (!r.reservadas && !r.enviados) break; }
    assert.equal((await comprobantes(p.id))[0].tipo, 'Boleta');
    await configurar();
  });

  it('consulta de RUC: sin proveedores configurados avisa que se escriba a mano', async () => {
    const r = await admin.get('/api/pagos/ruc/20512345678');
    assert.equal(r.status, 503);
    assert.match(r.datos.error, /a mano/);
    assert.equal((await admin.get('/api/pagos/ruc/123')).status, 400);
  });
});
