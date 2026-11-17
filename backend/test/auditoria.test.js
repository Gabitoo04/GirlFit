// Módulo de Auditoría: actividad de usuarios y verificación de pagos.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
// Número de operación del comprobante de Yape/Plin (obligatorio en recepción y distinto en cada pago)
const op = () => String(Math.floor(1e7 + Math.random() * 9e7));
const { iniciar, CREDENCIALES } = require('./helpers/entorno');

let ctx, admin, plan;

before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  [[plan]] = await ctx.pool.query("SELECT id FROM membresias WHERE estado = 'Activo' ORDER BY id LIMIT 1");
});
after(() => ctx.cerrar());

describe('Auditoría: actividad', () => {
  it('registra logins fallidos con usuario e IP', async () => {
    await ctx.cliente().post('/api/login', { correo: CREDENCIALES.recepcion.correo, password: 'incorrecta' });
    const r = await admin.get('/api/auditoria/actividad?accion=LOGIN_FALLIDO');
    assert.equal(r.status, 200);
    const ev = r.datos.filas.find(f => f.usuario === CREDENCIALES.recepcion.nombre);
    assert.ok(ev, 'el intento fallido aparece en la auditoría');
    assert.equal(ev.modulo, 'auth');
    assert.ok(ev.ip);
  });

  it('filtra por módulo y muestra el detalle "antes / después" de una edición', async () => {
    const c = await ctx.crearClienta();
    await admin.put(`/api/clientes/${c.id}`, { documento: c.dni, nombre: 'Nombre Cambiado' });
    const r = await admin.get('/api/auditoria/actividad?modulo=clientes&accion=MODIFICACION');
    const ev = r.datos.filas.find(f => f.entidad_id === c.id);
    assert.ok(ev);
    assert.equal(ev.detalle.nombre.despues, 'Nombre Cambiado');
    assert.ok(r.datos.filas.every(f => f.modulo === 'clientes'));
  });

  it('pagina de 10 en 10 e informa el total', async () => {
    const r = await admin.get('/api/auditoria/actividad?pagina=1');
    assert.equal(r.datos.porPagina, 10);
    assert.ok(r.datos.total >= r.datos.filas.length);
  });

  it('rechaza fechas inválidas', async () => {
    assert.equal((await admin.get('/api/auditoria/actividad?desde=ayer')).status, 400);
  });

  it('exporta CSV para Excel (BOM) y neutraliza fórmulas', async () => {
    const c = await ctx.crearClienta();
    await admin.put(`/api/clientes/${c.id}`, { documento: c.dni, nombre: '=HYPERLINK("http://malo")' });
    const res = await admin.crudo('/api/auditoria/actividad/exportar?modulo=clientes');
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/csv/);
    const bytes = Buffer.from(await res.arrayBuffer());
    // (res.text() quitaría el BOM al decodificar; por eso se revisan los bytes)
    assert.deepEqual([...bytes.subarray(0, 3)], [0xEF, 0xBB, 0xBF], 'BOM para que Excel respete tildes');
    const texto = bytes.toString('utf8');
    assert.ok(!/;"=HYPERLINK/.test(texto), 'una celda no puede empezar con "="');
  });
});

describe('Auditoría: verificación de pagos', () => {
  it('muestra quién cobró, quién anuló y por qué, con totales por estado', async () => {
    const c = await ctx.crearClienta();
    const ren = await admin.post('/api/membresias/renovar', { cliente_id: c.id, plan_id: plan.id, metodo_pago: 'Plin', operacion: op() });
    await admin.post(`/api/pagos/${ren.datos.pago_id}/anular`, { pin: require('./helpers/pin')(), motivo: 'Prueba de auditoría' });

    const r = await admin.get(`/api/auditoria/pagos?texto=${c.dni}`);
    assert.equal(r.status, 200);
    const p = r.datos.filas.find(f => f.id === ren.datos.pago_id);
    assert.equal(p.registrado_por, CREDENCIALES.admin.nombre);
    assert.equal(p.anulado_por, CREDENCIALES.admin.nombre);
    assert.equal(p.anulado_motivo, 'Prueba de auditoría');
    assert.equal(p.estado, 'Anulado');
    assert.equal(p.tipo, 'Renovación');
    assert.ok(r.datos.resumen.porEstado.some(e => e.estado === 'Anulado'));
  });

  it('los totales cobrados no incluyen pagos anulados', async () => {
    const c = await ctx.crearClienta();
    const ok = await admin.post('/api/membresias/renovar', { cliente_id: c.id, plan_id: plan.id, metodo_pago: 'Yape', operacion: op() });
    const r = await admin.get(`/api/auditoria/pagos?texto=${c.dni}&estado=Pagado`);
    const [[pago]] = await ctx.pool.query('SELECT monto FROM pagos WHERE id = ?', [ok.datos.pago_id]);
    const yape = r.datos.resumen.porMetodo.find(m => m.metodo === 'Yape');
    assert.equal(Number(yape.total), Number(pago.monto));
  });
});

describe('Auditoría: permisos', () => {
  it('un perfil sin el módulo "auditoria" no puede verla', async () => {
    const recepcion = await ctx.cliente().login('recepcion');
    assert.equal((await recepcion.get('/api/auditoria/actividad')).status, 403);
    assert.equal((await recepcion.get('/api/auditoria/pagos')).status, 403);
  });
});
