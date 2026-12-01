// Derecho de cancelación (Ley 29733) desde recepción: Clientes -> ⋮ -> "Borrar sus datos (lo pidió)".
// Borrado lógico: la fila queda 'Eliminado' con los pagos; los datos personales se vacían; biometría y tokens se borran.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx, admin;
before(async () => { ctx = await iniciar(); admin = await ctx.cliente().login('admin'); });
after(() => ctx.cerrar());

describe('Borrar los datos de una clienta a su pedido (recepción)', () => {
  it('pide el DNI correcto para confirmar', async () => {
    const c = await ctx.crearClienta({ conMembresia: true });
    const mal = await admin.post(`/api/clientes/${c.id}/borrar-datos`, { documento: '11111111' });
    assert.equal(mal.status, 400, JSON.stringify(mal.datos));
    assert.match(mal.datos.error, /no coincide/);
    const [[sigue]] = await ctx.pool.query('SELECT estado, documento FROM clientes WHERE id = ?', [c.id]);
    assert.equal(sigue.estado, 'Activo');
    assert.equal(sigue.documento, c.dni);
  });

  it('borra sus datos personales, biometría y accesos; la fila y sus pagos quedan (borrado lógico)', async () => {
    const c = await ctx.crearClienta({ conMembresia: true });
    await ctx.pool.query("UPDATE clientes SET correo = ?, telefono = '987654321' WHERE id = ?", [`borrar.${c.dni}@prueba.com`, c.id]);
    await ctx.pool.query("INSERT INTO pagos (cliente_id, concepto, monto, metodo_pago, estado, fecha_pago) VALUES (?, 'Membresía', 100, 'Efectivo', 'Pagado', '2020-01-15 10:00:00')", [c.id]); // antiguo: la facturación de las pruebas no lo toma
    await ctx.pool.query("INSERT INTO push_dispositivos (cliente_id, token) VALUES (?, ?)", [c.id, `ExponentPushToken[borrar${c.dni}]`]);
    const web = ctx.cliente();
    assert.equal((await ctx.entrarMiCuenta(web, c.dni)).status, 200);

    const r = await admin.post(`/api/clientes/${c.id}/borrar-datos`, { documento: c.dni });
    assert.equal(r.status, 200, JSON.stringify(r.datos));

    const [[f]] = await ctx.pool.query('SELECT nombre, documento, correo, telefono, estado FROM clientes WHERE id = ?', [c.id]);
    assert.deepEqual(f, { nombre: 'Cuenta eliminada', documento: null, correo: null, telefono: null, estado: 'Eliminado' }, 'la fila queda, sin datos');
    const [[{ pagos }]] = await ctx.pool.query('SELECT COUNT(*) pagos FROM pagos WHERE cliente_id = ?', [c.id]);
    assert.equal(Number(pagos), 1, 'los pagos se conservan');
    const [[{ activas }]] = await ctx.pool.query("SELECT COUNT(*) activas FROM clientes_membresias WHERE cliente_id = ? AND estado = 'Activa'", [c.id]);
    assert.equal(Number(activas), 0, 'sus membresías activas se cancelan');
    const [[{ push }]] = await ctx.pool.query('SELECT COUNT(*) push FROM push_dispositivos WHERE cliente_id = ?', [c.id]);
    assert.equal(Number(push), 0, 'sin celulares para avisos');
    assert.equal((await web.get('/api/publico/mi-cuenta')).status, 401, 'su sesión de Mi cuenta se cerró');
    // La bitácora no guarda su DNI (se está borrando)
    const [[b]] = await ctx.pool.query("SELECT accion, descripcion FROM bitacora WHERE descripcion LIKE ? ORDER BY id DESC LIMIT 1", [`%#${c.id} a su pedido%`]);
    assert.ok(b, 'queda en la bitácora');
    assert.doesNotMatch(b.descripcion, new RegExp(c.dni));
  });

  it('no se puede borrar dos veces', async () => {
    const c = await ctx.crearClienta();
    const ok = await admin.post(`/api/clientes/${c.id}/borrar-datos`, { documento: c.dni });
    assert.equal(ok.status, 200);
    const otra = await admin.post(`/api/clientes/${c.id}/borrar-datos`, { documento: c.dni });
    assert.equal(otra.status, 404, 'ya no hay datos que borrar');
  });
});
