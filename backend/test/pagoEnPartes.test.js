// Pago en partes (pedido del docente): "te pago 50 en Yape y 50 en efectivo", solo en recepción. El cierre de caja
// cuenta cada parte en su método y los montos nunca se redondean (490.70 queda 490.70).
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
// Número de operación del comprobante de Yape/Plin (obligatorio en recepción y distinto en cada pago)
const op = () => String(Math.floor(1e7 + Math.random() * 9e7));
const { iniciar } = require('./helpers/entorno');

let ctx, admin, plan, producto;
const caja = async () => (await admin.get('/api/caja')).datos;
const medio = (c, m) => c.actual.porMedio.find(x => x.medio === m).total;
const metodo = (c, m) => (c.actual.porMetodo.find(x => x.metodo === m) || { total: 0 }).total;
const partesDe = async (pagoId) => (await ctx.pool.query('SELECT metodo_pago, monto FROM pagos_partes WHERE pago_id = ? ORDER BY id', [pagoId]))[0]
  .map(p => [p.metodo_pago, Number(p.monto)]);

before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  [[plan]] = await ctx.pool.query("SELECT id, nombre, precio FROM membresias WHERE estado = 'Activo' ORDER BY precio DESC LIMIT 1");
  [[producto]] = await ctx.pool.query("SELECT id, precio FROM productos WHERE nombre = 'Proteína de prueba'");
});
after(() => ctx.cerrar());

describe('Pago en partes', () => {
  it('pago manual: 50 en Yape y 50.70 en efectivo; la caja cuenta cada parte en su método y no redondea', async () => {
    const c = await ctx.crearClienta();
    const antes = await caja();
    const numero = op();
    const r = await admin.post('/api/pagos', {
      cliente_id: c.id, concepto: 'Clase suelta', monto: '100.70', metodo_pago: 'Mixto',
      partes: [{ metodo_pago: 'Yape', operacion: `${numero.slice(0, 4)} ${numero.slice(4)}`, monto: 50 }, { metodo_pago: 'Efectivo', monto: '50.70' }]
    });
    assert.equal(r.status, 201, JSON.stringify(r.datos));
    const [[pago]] = await ctx.pool.query('SELECT id, monto, metodo_pago, comprobante FROM pagos WHERE cliente_id = ?', [c.id]);
    assert.equal(pago.metodo_pago, 'Mixto');
    assert.equal(Number(pago.monto), 100.7, 'el total tal cual');
    assert.match(pago.comprobante, /^NV-\d{6}$/);
    assert.deepEqual(await partesDe(pago.id), [['Yape', 50], ['Efectivo', 50.7]]);

    const despues = await caja();
    assert.equal(+(medio(despues, 'Efectivo') - medio(antes, 'Efectivo')).toFixed(2), 50.7, 'solo la parte en efectivo entra al efectivo esperado');
    assert.equal(+(medio(despues, 'Yape/Plin') - medio(antes, 'Yape/Plin')).toFixed(2), 50);
    assert.equal(+(metodo(despues, 'Yape') - metodo(antes, 'Yape')).toFixed(2), 50);
    assert.equal(+(despues.actual.totalCobrado - antes.actual.totalCobrado).toFixed(2), 100.7);
    assert.equal(despues.actual.cantidadPagos - antes.actual.cantidadPagos, 1, 'un pago en partes cuenta como un pago');
    assert.ok(!despues.actual.porMetodo.some(m => m.metodo === 'Mixto'), '"Mixto" no aparece como método en la caja');

    // La lista de pagos muestra las partes
    const lista = await admin.get(`/api/pagos?pagina=1&q=${c.dni}`);
    const fila = lista.datos.filas.find(x => x.id === pago.id);
    assert.equal(fila.metodo_detalle, `Yape S/ 50.00 (op. ${numero}) + Efectivo S/ 50.70`, 'con el número de operación, sin espacios');
  });

  it('cobrar un pago Pendiente en partes (60 en efectivo y 40 en tarjeta)', async () => {
    const c = await ctx.crearClienta();
    const p = await admin.post('/api/pagos', { cliente_id: c.id, concepto: 'Saldo pendiente', monto: '100.00', metodo_pago: 'Efectivo', estado: 'Pendiente' });
    const id = p.datos.id || (await ctx.pool.query('SELECT id FROM pagos WHERE cliente_id = ? ORDER BY id DESC LIMIT 1', [c.id]))[0][0].id;
    const mal = await admin.put(`/api/pagos/${id}`, { estado: 'Pagado', metodo_pago: 'Mixto', partes: [{ metodo_pago: 'Efectivo', monto: 60 }, { metodo_pago: 'Tarjeta', monto: 10 }] });
    assert.equal(mal.status, 400, 'no suma el total');
    const r = await admin.put(`/api/pagos/${id}`, { estado: 'Pagado', metodo_pago: 'Mixto', partes: [{ metodo_pago: 'Efectivo', monto: 60 }, { metodo_pago: 'Tarjeta', monto: '40.00' }] });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const [[pago]] = await ctx.pool.query('SELECT estado, metodo_pago FROM pagos WHERE id = ?', [id]);
    assert.equal(pago.estado, 'Pagado');
    assert.equal(pago.metodo_pago, 'Mixto');
    const [partes] = await ctx.pool.query('SELECT metodo_pago, monto FROM pagos_partes WHERE pago_id = ? ORDER BY monto DESC', [id]);
    assert.deepEqual(partes.map(x => [x.metodo_pago, Number(x.monto)]), [['Efectivo', 60], ['Tarjeta', 40]]);
  });

  it('las partes tienen que sumar justo el total, con métodos distintos', async () => {
    const c = await ctx.crearClienta();
    const pedir = (partes, monto = 100) => admin.post('/api/pagos', { cliente_id: c.id, concepto: 'Clase', monto, metodo_pago: 'Mixto', partes });
    let r = await pedir([{ metodo_pago: 'Yape', operacion: op(), monto: 50 }, { metodo_pago: 'Efectivo', monto: 49.99 }]);
    assert.equal(r.status, 400);
    assert.match(r.datos.error, /faltan S\/ 0\.01/);
    r = await pedir([{ metodo_pago: 'Yape', operacion: op(), monto: 60 }, { metodo_pago: 'Efectivo', monto: 50 }]);
    assert.match(r.datos.error, /pasan en S\/ 10\.00/);
    r = await pedir([{ metodo_pago: 'Yape', operacion: op(), monto: 50 }, { metodo_pago: 'Yape', operacion: op(), monto: 50 }]);
    assert.match(r.datos.error, /método distinto/);
    r = await pedir([{ metodo_pago: 'Yape', operacion: op(), monto: 100 }]);
    assert.match(r.datos.error, /al menos 2 partes/);
    r = await pedir([{ metodo_pago: 'Bitcoin', monto: 50 }, { metodo_pago: 'Efectivo', monto: 50 }]);
    assert.match(r.datos.error, /método de la parte 1/);
    const [[{ n }]] = await ctx.pool.query('SELECT COUNT(*) n FROM pagos WHERE cliente_id = ?', [c.id]);
    assert.equal(n, 0, 'ningún intento a medias quedó guardado');
  });

  it('renovación en partes: las partes deben sumar el precio del catálogo', async () => {
    const c = await ctx.crearClienta();
    const precio = Number(plan.precio);
    const mal = await admin.post('/api/membresias/renovar', { cliente_id: c.id, plan_id: plan.id, metodo_pago: 'Mixto', partes: [{ metodo_pago: 'Yape', operacion: op(), monto: 1 }, { metodo_pago: 'Efectivo', monto: 1 }] });
    assert.equal(mal.status, 400);
    const [[{ m }]] = await ctx.pool.query('SELECT COUNT(*) m FROM clientes_membresias WHERE cliente_id = ?', [c.id]);
    assert.equal(m, 0, 'sin pago correcto no se crea la membresía');
    const yape = +(precio / 2).toFixed(2), efectivo = +(precio - yape).toFixed(2);
    const r = await admin.post('/api/membresias/renovar', { cliente_id: c.id, plan_id: plan.id, metodo_pago: 'Mixto', partes: [{ metodo_pago: 'Yape', operacion: op(), monto: yape }, { metodo_pago: 'Efectivo', monto: efectivo }] });
    assert.equal(r.status, 201, JSON.stringify(r.datos));
    assert.deepEqual(await partesDe(r.datos.pago_id), [['Yape', yape], ['Efectivo', efectivo]]);
  });

  it('venta de la tienda en partes (con el total que calcula el servidor)', async () => {
    const c = await ctx.crearClienta();
    const total = +(Number(producto.precio) * 2).toFixed(2);
    const r = await admin.post('/api/ventas', { cliente_id: c.id, carrito: [{ id: producto.id, cantidad: 2 }], metodo_pago: 'Mixto', partes: [{ metodo_pago: 'Tarjeta', monto: 10 }, { metodo_pago: 'Efectivo', monto: +(total - 10).toFixed(2) }] });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const [[pago]] = await ctx.pool.query('SELECT id, metodo_pago FROM pagos WHERE cliente_id = ?', [c.id]);
    assert.equal(pago.metodo_pago, 'Mixto');
    assert.deepEqual(await partesDe(pago.id), [['Tarjeta', 10], ['Efectivo', +(total - 10).toFixed(2)]]);
  });

  it('inscripción en recepción en partes', async () => {
    const dni = String(72000000 + Math.floor(Math.random() * 999999));
    const precio = Number(plan.precio);
    const r = await admin.post('/api/inscripcion', {
      acepta_terminos: true, fecha_nacimiento: '1995-05-05', documento: dni, nombre: 'Partes Prueba', correo: '', telefono: '', direccion: '',
      membresia_tipo: plan.nombre, metodo_pago: 'Mixto', partes: [{ metodo_pago: 'Plin', operacion: op(), monto: 20 }, { metodo_pago: 'Efectivo', monto: +(precio - 20).toFixed(2) }]
    });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const [[pago]] = await ctx.pool.query('SELECT id, metodo_pago FROM pagos WHERE cliente_id = ?', [r.datos.cliente_id]);
    assert.equal(pago.metodo_pago, 'Mixto');
    assert.equal((await partesDe(pago.id)).length, 2);
  });
});

describe('Número de operación de Yape, Plin y transferencia', () => {
  it('es obligatorio al cobrar en recepción con Yape, Plin o transferencia (también en cada parte); en efectivo o tarjeta no', async () => {
    const c = await ctx.crearClienta();
    for (const metodo of ['Yape', 'Plin', 'Transferencia']) {
      const r = await admin.post('/api/pagos', { cliente_id: c.id, concepto: 'Clase suelta', monto: 15, metodo_pago: metodo });
      assert.equal(r.status, 400);
      assert.match(r.datos.error, new RegExp(`número de operación del ${metodo}`));
    }
    assert.equal((await admin.post('/api/pagos', { cliente_id: c.id, concepto: 'Clase suelta', monto: 15, metodo_pago: 'Yape', operacion: '12' })).status, 400, 'muy corto');
    // Forma según el método: Yape y Plin solo números; nada de todos iguales ni de 26 cifras
    for (const [metodo, operacion] of [['Yape', '1'.repeat(26)], ['Yape', '111111'], ['Yape', 'AB123456'], ['Plin', '1234567890123'], ['Transferencia', 'XXXXXXXX']]) {
      const r = await admin.post('/api/pagos', { cliente_id: c.id, concepto: 'Clase suelta', monto: 15, metodo_pago: metodo, operacion });
      assert.equal(r.status, 400, `${metodo} ${operacion} no pasa`);
      assert.match(r.datos.error, /no es válido/);
    }
    const parteMala = await admin.post('/api/pagos', { cliente_id: c.id, concepto: 'Clase', monto: 70, metodo_pago: 'Mixto',
      partes: [{ metodo_pago: 'Efectivo', monto: 50 }, { metodo_pago: 'Yape', monto: 20, operacion: '1'.repeat(26) }] });
    assert.equal(parteMala.status, 400, 'tampoco en una parte del pago');
    assert.equal((await admin.post('/api/pagos', { cliente_id: c.id, concepto: 'Clase suelta', monto: 15, metodo_pago: 'Efectivo' })).status, 201);
    assert.equal((await admin.post('/api/pagos', { cliente_id: c.id, concepto: 'Clase suelta', monto: 15, metodo_pago: 'Tarjeta' })).status, 201);
    const partes = await admin.post('/api/pagos', { cliente_id: c.id, concepto: 'Clase', monto: 100, metodo_pago: 'Mixto', partes: [{ metodo_pago: 'Yape', monto: 50 }, { metodo_pago: 'Efectivo', monto: 50 }] });
    assert.equal(partes.status, 400);
    assert.match(partes.datos.error, /número de operación del Yape de la parte 1/);
    // Un pago Pendiente no lo pide hasta que se cobra
    const pend = await admin.post('/api/pagos', { cliente_id: c.id, concepto: 'Debe', monto: 20, metodo_pago: 'Yape', estado: 'Pendiente' });
    assert.equal(pend.status, 201, JSON.stringify(pend.datos));
    const id = pend.datos.id;
    assert.equal((await admin.put(`/api/pagos/${id}`, { estado: 'Pagado' })).status, 400, 'al cobrarlo pide el número');
    assert.equal((await admin.put(`/api/pagos/${id}`, { estado: 'Pagado', operacion: op() })).status, 200);
  });

  it('la misma captura no sirve dos veces: el número ya usado se rechaza (aunque sea en otra parte o en una inscripción); anulado, se libera', async () => {
    const c = await ctx.crearClienta();
    const numero = op();
    const primero = await admin.post('/api/pagos', { cliente_id: c.id, concepto: 'Clase suelta', monto: 15, metodo_pago: 'Yape', operacion: numero });
    assert.equal(primero.status, 201);
    // En Pagos se encuentra buscando el número (para revisar un comprobante dudoso)
    const busca = await admin.get(`/api/pagos?pagina=1&q=${numero}`);
    assert.ok(busca.datos.filas.some(f => f.id === primero.datos.id && f.operacion === numero));
    const otra = await admin.post('/api/pagos', { cliente_id: c.id, concepto: 'Clase suelta', monto: 15, metodo_pago: 'Yape', operacion: ` ${numero.slice(0, 4)}-${numero.slice(4)} ` });
    assert.equal(otra.status, 409, 'con espacios o guiones es el mismo número');
    assert.match(otra.datos.error, /ya se registró en el pago NV-/);
    const enParte = await admin.post('/api/pagos', { cliente_id: c.id, concepto: 'Clase', monto: 100, metodo_pago: 'Mixto', partes: [{ metodo_pago: 'Yape', monto: 50, operacion: numero }, { metodo_pago: 'Efectivo', monto: 50 }] });
    assert.equal(enParte.status, 409);
    const otroNumero = op();
    const mixto = await admin.post('/api/pagos', { cliente_id: c.id, concepto: 'Clase', monto: 100, metodo_pago: 'Mixto', partes: [{ metodo_pago: 'Plin', monto: 50, operacion: otroNumero }, { metodo_pago: 'Efectivo', monto: 50 }] });
    assert.equal(mixto.status, 201, JSON.stringify(mixto.datos));
    assert.ok((await admin.get(`/api/pagos?pagina=1&q=${otroNumero}`)).datos.filas.some(f => f.id === mixto.datos.id), 'también encuentra el de una parte');
    const ins = await admin.post('/api/inscripcion', { acepta_terminos: true, fecha_nacimiento: '1995-05-05', documento: String(72000000 + Math.floor(Math.random() * 999999)), nombre: 'Captura Repetida',
      correo: '', telefono: '', direccion: '', membresia_tipo: plan.nombre, metodo_pago: 'Yape', operacion: numero });
    assert.equal(ins.status, 409, 'tampoco en una inscripción');
    assert.equal((await admin.post('/api/pagos', { cliente_id: c.id, concepto: 'Clase suelta', monto: 15, metodo_pago: 'Plin', operacion: numero })).status, 201, 'en otro método es otro comprobante');
    await admin.post(`/api/pagos/${primero.datos.id}/anular`, { pin: require('./helpers/pin')(), motivo: 'Se registró mal' });
    assert.equal((await admin.post('/api/pagos', { cliente_id: c.id, concepto: 'Clase suelta', monto: 15, metodo_pago: 'Yape', operacion: numero })).status, 201, 'anulado, el número se puede volver a usar');
  });
});
