// Flujos que mueven dinero: inscripción, renovación, venta y anulación de pagos.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
// Número de operación del comprobante de Yape/Plin (obligatorio en recepción y distinto en cada pago)
const op = () => String(Math.floor(1e7 + Math.random() * 9e7));
const { iniciar } = require('./helpers/entorno');

let ctx, admin, planMensual;

before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  [[planMensual]] = await ctx.pool.query("SELECT id, nombre, precio, duracion_dias FROM membresias WHERE duracion_dias = 30 AND estado = 'Activo' ORDER BY precio DESC LIMIT 1");
});
after(() => ctx.cerrar());

describe('Inscripción', () => {
  it('crea clienta, membresía y pago con el precio del catálogo (no el del navegador)', async () => {
    const dni = String(71000000 + Math.floor(Math.random() * 999999));
    const r = await admin.post('/api/inscripcion', { acepta_terminos: true, fecha_nacimiento: '1995-05-05', 
      documento: dni, nombre: 'Inscrita Prueba', correo: '', telefono: '', direccion: '',
      membresia_tipo: planMensual.nombre, monto_pago: 1, metodo_pago: 'Yape', operacion: op()
    });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const [[pago]] = await ctx.pool.query('SELECT monto, metodo_pago, comprobante FROM pagos WHERE cliente_id = ?', [r.datos.cliente_id]);
    assert.equal(Number(pago.monto), Number(planMensual.precio));
    assert.equal(pago.metodo_pago, 'Yape');
    assert.match(pago.comprobante, /^NV-\d{6}$/);
    const [[{ correo }]] = await ctx.pool.query('SELECT correo FROM clientes WHERE id = ?', [r.datos.cliente_id]);
    assert.equal(correo, null, 'correo vacío debe guardarse como NULL');
    const [[vendida]] = await ctx.pool.query('SELECT catalogo_id FROM clientes_membresias WHERE cliente_id = ?', [r.datos.cliente_id]);
    assert.equal(vendida.catalogo_id, planMensual.id, 'inscripción vinculada al catálogo');
  });

  it('rechaza DNI repetido de una clienta activa', async () => {
    const c = await ctx.crearClienta();
    const r = await admin.post('/api/inscripcion', { acepta_terminos: true, fecha_nacimiento: '1995-05-05',  documento: c.dni, nombre: 'Otra', membresia_tipo: planMensual.nombre, metodo_pago: 'Yape', operacion: op() });
    assert.equal(r.status, 400);
  });

  it('reinscribir a una clienta eliminada con membresía vigente no la superpone', async () => {
    const c = await ctx.crearClienta({ conMembresia: true, dias: 10 });
    await ctx.pool.query("UPDATE clientes SET estado = 'Eliminado' WHERE id = ?", [c.id]);
    const r = await admin.post('/api/inscripcion', { acepta_terminos: true, fecha_nacimiento: '1995-05-05',  documento: c.dni, nombre: 'Vuelve', membresia_tipo: planMensual.nombre, metodo_pago: 'Efectivo' });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const [[m]] = await ctx.pool.query("SELECT DATE_FORMAT(fecha_inicio, '%Y-%m-%d') ini, DATE_FORMAT(CURDATE() + INTERVAL 11 DAY, '%Y-%m-%d') esperado FROM clientes_membresias WHERE cliente_id = ? ORDER BY id DESC LIMIT 1", [c.id]);
    assert.equal(m.ini, m.esperado);
  });

  it('rechaza métodos de pago inválidos', async () => {
    const r = await admin.post('/api/inscripcion', { acepta_terminos: true, fecha_nacimiento: '1995-05-05',  documento: '79999990', nombre: 'X', membresia_tipo: planMensual.nombre, metodo_pago: 'POS' });
    assert.equal(r.status, 400);
  });
});

describe('Renovación', () => {
  it('con membresía vigente, la nueva empieza al día siguiente del vencimiento', async () => {
    const c = await ctx.crearClienta({ conMembresia: true, dias: 10 });
    const prev = await admin.get(`/api/membresias/renovar/previsualizar?cliente_id=${c.id}&plan_id=${planMensual.id}`);
    assert.equal(prev.status, 200);
    assert.ok(prev.datos.membresiaActual);
    const r = await admin.post('/api/membresias/renovar', { cliente_id: c.id, plan_id: planMensual.id, metodo_pago: 'Efectivo' });
    assert.equal(r.status, 201, JSON.stringify(r.datos));
    const [[vigente]] = await ctx.pool.query("SELECT DATE_FORMAT(CURDATE() + INTERVAL 11 DAY, '%Y-%m-%d') esperado");
    assert.equal(r.datos.inicio, vigente.esperado);
    const [[pago]] = await ctx.pool.query('SELECT membresia_id, monto FROM pagos WHERE id = ?', [r.datos.pago_id]);
    assert.equal(pago.membresia_id, r.datos.membresia_id, 'pago y membresía enlazados');
    const [[vendida]] = await ctx.pool.query('SELECT catalogo_id, tipo FROM clientes_membresias WHERE id = ?', [r.datos.membresia_id]);
    assert.equal(vendida.catalogo_id, planMensual.id, 'vinculada a su membresía del catálogo');
    assert.equal(vendida.tipo, planMensual.nombre);
  });

  it('sin membresía vigente empieza hoy', async () => {
    const c = await ctx.crearClienta();
    const r = await admin.post('/api/membresias/renovar', { cliente_id: c.id, plan_id: planMensual.id, metodo_pago: 'Plin', operacion: op() });
    assert.equal(r.status, 201);
    const [[hoy]] = await ctx.pool.query("SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d') d");
    assert.equal(r.datos.inicio, hoy.d);
  });

  it('anular el pago de una renovación cancela la membresía', async () => {
    const c = await ctx.crearClienta();
    const r = await admin.post('/api/membresias/renovar', { cliente_id: c.id, plan_id: planMensual.id, metodo_pago: 'Yape', operacion: op() });
    const a = await admin.post(`/api/pagos/${r.datos.pago_id}/anular`, { pin: require('./helpers/pin')(), motivo: 'Cobro duplicado' });
    assert.equal(a.status, 200);
    const [[m]] = await ctx.pool.query('SELECT estado FROM clientes_membresias WHERE id = ?', [r.datos.membresia_id]);
    assert.equal(m.estado, 'Cancelada');
  });
});

describe('Ventas de tienda', () => {
  it('cobra el precio de la BD, descuenta stock y la anulación lo devuelve', async () => {
    const c = await ctx.crearClienta();
    const [[p]] = await ctx.pool.query("SELECT id, precio, stock FROM productos WHERE nombre = 'Proteína de prueba'");
    const v = await admin.post('/api/ventas', { cliente_id: c.id, carrito: [{ id: p.id, cantidad: 2, precio: 0.01 }], metodo_pago: 'Efectivo' });
    assert.equal(v.status, 200, JSON.stringify(v.datos));
    assert.equal(v.datos.total, Number(p.precio) * 2);
    const [[tras]] = await ctx.pool.query('SELECT stock FROM productos WHERE id = ?', [p.id]);
    assert.equal(tras.stock, p.stock - 2);

    const [[pago]] = await ctx.pool.query('SELECT id, comprobante FROM pagos WHERE cliente_id = ? ORDER BY id DESC LIMIT 1', [c.id]);
    assert.match(pago.comprobante, /^NV-/);
    await admin.post(`/api/pagos/${pago.id}/anular`, { pin: require('./helpers/pin')(), motivo: 'Devolución del producto' });
    const [[final]] = await ctx.pool.query('SELECT stock FROM productos WHERE id = ?', [p.id]);
    assert.equal(final.stock, p.stock);
  });

  it('no vende más que el stock disponible', async () => {
    const c = await ctx.crearClienta();
    const [[p]] = await ctx.pool.query("SELECT id, stock FROM productos WHERE nombre = 'Proteína de prueba'");
    const v = await admin.post('/api/ventas', { cliente_id: c.id, carrito: [{ id: p.id, cantidad: p.stock + 1 }], metodo_pago: 'Yape', operacion: op() });
    assert.equal(v.status, 400);
  });

  it('cantidades raras en el carrito se rechazan (antes "2abc" valía 2 y 1.5 valía 1)', async () => {
    const c = await ctx.crearClienta();
    const [[p]] = await ctx.pool.query("SELECT id FROM productos WHERE nombre = 'Proteína de prueba'");
    for (const cantidad of ['2abc', 1.5, '1.5', '1e1', -1, 0, '', null, ' ', '99999']) {
      const v = await admin.post('/api/ventas', { cliente_id: c.id, carrito: [{ id: p.id, cantidad }], metodo_pago: 'Efectivo' });
      assert.equal(v.status, 400, `cantidad ${JSON.stringify(cantidad)}`);
    }
    const [[{ n }]] = await ctx.pool.query('SELECT COUNT(*) AS n FROM pagos WHERE cliente_id = ?', [c.id]);
    assert.equal(n, 0, 'no se cobró nada');
    assert.equal((await admin.post('/api/ventas', { cliente_id: c.id, carrito: [{ id: p.id, cantidad: '2' }], metodo_pago: 'Efectivo' })).status, 200, '"2" escrito como texto sí vale');
  });
});

describe('Pagos', () => {
  it('un pago cobrado no cambia de monto y no se puede borrar', async () => {
    const c = await ctx.crearClienta();
    const p = await admin.post('/api/pagos', { cliente_id: c.id, concepto: 'Clase suelta', monto: 15, metodo_pago: 'Yape', operacion: op() });
    assert.equal(p.status, 201);
    assert.equal((await admin.put(`/api/pagos/${p.datos.id}`, { monto: 1 })).status, 400);
    assert.equal((await admin.del(`/api/pagos/${p.datos.id}`)).status, 405);
    assert.equal((await admin.post(`/api/pagos/${p.datos.id}/anular`, { pin: require('./helpers/pin')(), motivo: 'no' })).status, 400, 'exige motivo');
  });

  it('queda registrado en la bitácora con módulo y detalle', async () => {
    const [[b]] = await ctx.pool.query("SELECT modulo, entidad, detalle FROM bitacora WHERE accion = 'ANULACION' ORDER BY id DESC LIMIT 1");
    assert.equal(b.modulo, 'pagos');
    assert.ok(JSON.parse(b.detalle).motivo);
  });
});
