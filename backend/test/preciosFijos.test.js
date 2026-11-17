// Precios fijos (pedido de la dueña, 17/11/2026): un cobro libre no puede hacerse pasar por una membresía,
// inscripción o producto (esos se cobran con su precio del catálogo). Los cobros libres de verdad siguen.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx, admin, plan, producto;
before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  [[plan]] = await ctx.pool.query("SELECT nombre FROM membresias WHERE estado = 'Activo' LIMIT 1");
  [[producto]] = await ctx.pool.query("SELECT nombre FROM productos WHERE estado = 'Activo' LIMIT 1");
});
after(() => ctx.cerrar());

const cobrar = async (concepto, monto = '5.00') => {
  const c = await ctx.crearClienta();
  return admin.post('/api/pagos', { cliente_id: c.id, concepto, monto, metodo_pago: 'Efectivo' });
};

describe('Cobro libre con precio a mano', () => {
  it('no sirve para membresías, inscripciones ni productos (sin importar mayúsculas o tildes)', async () => {
    for (const concepto of ['Membresía', 'membresia mensual barata', 'INSCRIPCIÓN', 'Renovación', plan.nombre, `${plan.nombre} - noviembre`, producto.nombre]) {
      const r = await cobrar(concepto);
      assert.equal(r.status, 400, `${concepto}: ${JSON.stringify(r.datos)}`);
    }
  });
  it('los cobros libres de verdad siguen (clase suelta, saldo, casillero)', async () => {
    for (const concepto of ['Clase suelta', 'Saldo de membresía', 'Alquiler de casillero']) {
      const r = await cobrar(concepto);
      assert.ok(r.status < 300, `${concepto}: ${JSON.stringify(r.datos)}`);
    }
  });
  it('tampoco se le cambia el concepto después a una membresía', async () => {
    const r = await cobrar('Clase suelta');
    const id = r.datos.id || (await ctx.pool.query("SELECT id FROM pagos WHERE concepto = 'Clase suelta' ORDER BY id DESC LIMIT 1"))[0][0].id;
    assert.equal((await admin.put(`/api/pagos/${id}`, { concepto: plan.nombre })).status, 400);
  });
});
