// Facturación electrónica SUNAT en modo seguro: desactivada por defecto, candados de configuración,
// boleta por cada pago cobrado y NOTA DE CRÉDITO al anular (nunca se borra un comprobante).
// Usa el proveedor simulado: no se conecta a Nubefact ni a SUNAT.
const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');
const facturacion = require('../src/services/facturacion');
const simulado = require('../src/services/facturacion/simulado');

let ctx, admin;
const VARIABLES = ['FACTURACION_MODO', 'FACTURACION_PROVEEDOR', 'FACTURACION_DESDE', 'NUBEFACT_RUTA', 'NUBEFACT_TOKEN'];
const hoy = () => require('../src/utils/constantes').fechaLocal();

before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
});
after(() => { VARIABLES.forEach(v => delete process.env[v]); return ctx.cerrar(); });
beforeEach(() => {
  VARIABLES.forEach(v => delete process.env[v]);
  Object.assign(simulado.forzar, { fallos: 0, rechazo: false, enviadoSinRespuesta: false });
});

const modoPruebas = () => Object.assign(process.env, { FACTURACION_MODO: 'pruebas', FACTURACION_PROVEEDOR: 'simulado', FACTURACION_DESDE: hoy() });

// La base de prueba acumula pagos de otras pruebas: se procesa hasta que no quede nada
async function procesarTodo() {
  for (let i = 0; i < 40; i++) {
    const r = await facturacion.procesar();
    if (!r.activo || r.error || (!r.reservadas && !r.enviados && !r.errores)) return r;
  }
}

async function pagoCobrado(monto = 100) {
  const c = await ctx.crearClienta();
  const [r] = await ctx.pool.query("INSERT INTO pagos (cliente_id, concepto, monto, metodo_pago, estado) VALUES (?, 'Membresía mensual', ?, 'Efectivo', 'Pagado')", [c.id, monto]);
  return r.insertId;
}
const comprobantes = async (pagoId) => (await ctx.pool.query('SELECT * FROM comprobantes_electronicos WHERE pago_id = ? ORDER BY id', [pagoId]))[0];
const anular = (id) => admin.post(`/api/pagos/${id}/anular`, { pin: require('./helpers/pin')(), motivo: 'Cobro duplicado por error' });

describe('Facturación: modo seguro', () => {
  it('desactivada por defecto: no emite nada', async () => {
    const pagoId = await pagoCobrado();
    const r = await facturacion.procesar();
    assert.equal(r.activo, false);
    assert.equal(facturacion.config().modo, 'desactivado');
    assert.deepEqual(await comprobantes(pagoId), []);
  });

  it('pruebas sin fecha de inicio ni credenciales: avisa y no emite', () => {
    process.env.FACTURACION_MODO = 'pruebas';
    const c = facturacion.config();
    assert.equal(c.activo, false);
    assert.ok(c.problemas.some(p => /fecha desde la que se emiten/.test(p)));
    assert.ok(c.problemas.some(p => /NUBEFACT_TOKEN/.test(p)));
  });

  it('producción exige RUC real y no permite el proveedor simulado', () => {
    Object.assign(process.env, { FACTURACION_MODO: 'produccion', FACTURACION_PROVEEDOR: 'simulado', FACTURACION_DESDE: hoy() });
    const c = facturacion.config();
    assert.equal(c.activo, false);
    assert.ok(c.problemas.some(p => /simulado solo se permite/.test(p)));
    assert.ok(c.problemas.some(p => /Datos del Gimnasio/.test(p)));
  });

  it('un modo mal escrito no activa nada', () => {
    process.env.FACTURACION_MODO = 'produccíon';
    assert.equal(facturacion.config().activo, false);
  });
});

describe('Facturación: boletas y notas de crédito (proveedor simulado)', () => {
  it('cada pago cobrado desde la fecha de inicio recibe su boleta; los anteriores no', async () => {
    modoPruebas();
    const viejo = await pagoCobrado();
    await ctx.pool.query('UPDATE pagos SET fecha_pago = NOW() - INTERVAL 2 DAY WHERE id = ?', [viejo]);
    const nuevo = await pagoCobrado(89.9);
    await procesarTodo();
    assert.deepEqual(await comprobantes(viejo), [], 'no se emite nada del pasado');
    const [b] = await comprobantes(nuevo);
    assert.equal(b.tipo, 'Boleta');
    assert.equal(b.serie, 'B001');
    assert.equal(b.modo, 'pruebas');
    assert.equal(b.estado, 'Aceptado');
    assert.equal(Number(b.total), 89.9);
    assert.ok(simulado.emitidos.has(`Boleta|B001-${b.numero}`));
  });

  it('anular un pago con boleta emite una nota de crédito que la referencia; la boleta no se borra', async () => {
    modoPruebas();
    const pagoId = await pagoCobrado(120);
    await procesarTodo();
    const [boleta] = await comprobantes(pagoId);
    const r = await anular(pagoId);
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal(r.datos.notasCredito.length, 1);
    assert.equal(r.datos.notasCredito[0].boleta, `B001-${boleta.numero}`);
    await procesarTodo();
    const [b, nota] = await comprobantes(pagoId);
    assert.equal(b.id, boleta.id);
    assert.equal(b.estado, 'Aceptado', 'la boleta sigue igual');
    assert.equal(nota.tipo, 'Nota de crédito');
    assert.equal(nota.serie, 'BC01');
    assert.equal(nota.modifica_id, boleta.id);
    assert.equal(Number(nota.total), 120);
    assert.equal(nota.motivo, 'Cobro duplicado por error');
    assert.equal(nota.estado, 'Aceptado');
    // Queda en la bitácora
    const [[bit]] = await ctx.pool.query("SELECT descripcion FROM bitacora WHERE entidad = 'pagos' AND entidad_id = ? AND accion = 'ANULACION'", [pagoId]);
    assert.match(bit.descripcion, /nota de crédito BC01-\d+ para la boleta B001-/);
  });

  it('un pago anulado antes de emitir su boleta no genera boleta ni nota', async () => {
    modoPruebas();
    const pagoId = await pagoCobrado();
    const r = await anular(pagoId);
    assert.deepEqual(r.datos.notasCredito, []);
    await procesarTodo();
    assert.deepEqual(await comprobantes(pagoId), []);
  });

  it('si el proveedor no responde queda "Error" y se reintenta solo', async () => {
    modoPruebas();
    await procesarTodo();
    const pagoId = await pagoCobrado();
    simulado.forzar.fallos = 1;
    const r = await facturacion.procesar();
    assert.equal(r.errores, 1);
    const [b] = await comprobantes(pagoId);
    assert.equal(b.estado, 'Error');
    assert.match(b.respuesta, /sin conexión/);
    await procesarTodo();
    const [otraVez] = await comprobantes(pagoId);
    assert.equal(otraVez.estado, 'Aceptado');
    assert.equal(otraVez.numero, b.numero, 'conserva su número');
  });

  it('la nota de crédito espera a que SUNAT acepte la boleta', async () => {
    modoPruebas();
    await procesarTodo();
    simulado.forzar.enviadoSinRespuesta = true;
    const pagoId = await pagoCobrado();
    await procesarTodo();
    assert.equal((await comprobantes(pagoId))[0].estado, 'Enviado');
    await anular(pagoId);
    await procesarTodo();
    let [, nota] = await comprobantes(pagoId);
    assert.equal(nota.estado, 'Pendiente', 'no se envía mientras la boleta no esté aceptada');
    simulado.forzar.enviadoSinRespuesta = false; // SUNAT respondió
    await procesarTodo();
    [, nota] = await comprobantes(pagoId);
    assert.equal(nota.estado, 'Aceptado');
  });

  it('boleta rechazada por SUNAT: al anular no se emite nota (no hay nada que anular)', async () => {
    modoPruebas();
    await procesarTodo();
    simulado.forzar.rechazo = true;
    const pagoId = await pagoCobrado();
    await procesarTodo();
    assert.equal((await comprobantes(pagoId))[0].estado, 'Rechazado');
    const r = await anular(pagoId);
    assert.deepEqual(r.datos.notasCredito, []);
  });

  it('un pago con comprobante no se puede borrar ni desde la base de datos', async () => {
    modoPruebas();
    const pagoId = await pagoCobrado();
    await procesarTodo();
    await assert.rejects(ctx.pool.query('DELETE FROM pagos WHERE id = ?', [pagoId]), /foreign key/i);
  });
});

describe('Facturación: panel en Configuración', () => {
  it('el administrador ve el modo y los últimos comprobantes; sin sesión no hay acceso', async () => {
    modoPruebas();
    const r = await admin.get('/api/facturacion');
    assert.equal(r.status, 200);
    assert.equal(r.datos.modo, 'pruebas');
    assert.equal(r.datos.activo, true);
    assert.ok(Array.isArray(r.datos.ultimos));
    const anonimo = ctx.cliente();
    assert.equal((await anonimo.get('/api/facturacion')).status, 401);
    assert.equal((await anonimo.post('/api/facturacion/procesar')).status, 401);
  });
});

describe('Nubefact (API simulada, sin internet)', () => {
  const nubefact = require('../src/services/facturacion/nubefact');
  const doc = {
    tipo: 'Boleta', serie: 'B001', numero: 7, fecha: '2026-10-14', descripcion: 'Membresía mensual', unidad: 'ZZ', total: 100, igv_porcentaje: 18,
    cliente: { tipo_documento: '1', documento: '12345678', nombre: 'Clienta Prueba', correo: 'c@prueba.pe' }
  };
  let fetchOriginal, respuestas, enviados;
  beforeEach(() => {
    Object.assign(process.env, { NUBEFACT_RUTA: 'https://api.nubefact.com/api/v1/demo', NUBEFACT_TOKEN: 'token-demo' });
    fetchOriginal = global.fetch; respuestas = []; enviados = [];
    global.fetch = async (url, o) => { enviados.push({ url, headers: o.headers, cuerpo: JSON.parse(o.body) }); const r = respuestas.shift(); return { status: r.status, json: async () => r.cuerpo }; };
  });
  after(() => { global.fetch = fetchOriginal; });

  it('boleta: precio con IGV incluido (100 = 84.75 + 15.25), DNI y fecha dd-mm-aaaa', async () => {
    respuestas.push({ status: 200, cuerpo: { aceptada_por_sunat: true, sunat_description: 'La Boleta numero B001-7, ha sido aceptada', enlace_del_pdf: 'https://x/pdf', codigo_hash: 'abc' } });
    const r = await nubefact.emitir(doc);
    assert.equal(r.estado, 'Aceptado');
    assert.equal(r.enlace_pdf, 'https://x/pdf');
    const { headers, cuerpo } = enviados[0];
    assert.equal(headers.Authorization, 'Token token="token-demo"');
    assert.equal(cuerpo.tipo_de_comprobante, 2);
    assert.equal(cuerpo.fecha_de_emision, '14-10-2026');
    assert.equal(cuerpo.total_gravada, 84.75);
    assert.equal(cuerpo.total_igv, 15.25);
    assert.equal(cuerpo.items[0].tipo_de_igv, 1);
    assert.equal(cuerpo.cliente_tipo_de_documento, '1');
  });

  it('nota de crédito: tipo 3, anulación de la operación y la boleta que modifica', () => {
    const c = nubefact.cuerpoComprobante({ ...doc, tipo: 'Nota de crédito', serie: 'BC01', numero: 1, modifica: { serie: 'B001', numero: 7 }, motivo: 'Cobro duplicado' });
    assert.equal(c.tipo_de_comprobante, 3);
    assert.equal(c.tipo_de_nota_de_credito, 1);
    assert.equal(c.documento_que_se_modifica_tipo, 2);
    assert.equal(c.documento_que_se_modifica_serie, 'B001');
    assert.equal(c.documento_que_se_modifica_numero, 7);
  });

  it('exonerado (IGV 0): sin IGV y con total exonerado', () => {
    const c = nubefact.cuerpoComprobante({ ...doc, igv_porcentaje: 0 });
    assert.equal(c.total_igv, 0);
    assert.equal(c.total_exonerada, 100);
    assert.equal(c.items[0].tipo_de_igv, 8);
  });

  it('boleta enviada esperando a SUNAT queda "Enviado"; un código 2xxx es rechazo', async () => {
    respuestas.push({ status: 200, cuerpo: { aceptada_por_sunat: false } });
    assert.equal((await nubefact.emitir(doc)).estado, 'Enviado');
    respuestas.push({ status: 200, cuerpo: { aceptada_por_sunat: false, sunat_responsecode: '2800', sunat_description: 'Documento inválido' } });
    assert.equal((await nubefact.emitir(doc)).estado, 'Rechazado');
  });

  it('"ya existe": se adopta solo si el total coincide (si no, ese número se usó fuera del sistema)', async () => {
    respuestas.push({ status: 400, cuerpo: { errors: 'Este documento ya existe en NubeFacT', codigo: 23 } }, { status: 200, cuerpo: { total: '100.00', aceptada_por_sunat: true } });
    assert.equal((await nubefact.emitir(doc)).estado, 'Aceptado');
    respuestas.push({ status: 400, cuerpo: { errors: 'Este documento ya existe en NubeFacT', codigo: 23 } }, { status: 200, cuerpo: { total: '55.00', aceptada_por_sunat: true } });
    await assert.rejects(nubefact.emitir(doc), /ya se usó fuera del sistema/);
  });

  it('error de datos: no se da por enviado', async () => {
    respuestas.push({ status: 400, cuerpo: { errors: 'El campo cliente_denominacion es obligatorio', codigo: 20 } });
    await assert.rejects(nubefact.emitir(doc), /no aceptó el comprobante/);
  });
});
