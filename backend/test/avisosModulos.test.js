// Circulitos del menú lateral: avisos sin leer contados por módulo, y al entrar al módulo quedan leídos.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx, admin, notif;
before(async () => { ctx = await iniciar(); admin = await ctx.cliente().login('admin'); notif = require('../src/services/notificacionesService'); });
after(() => ctx.cerrar());

describe('Avisos por módulo (menú lateral)', () => {
  it('cuenta los no leídos por módulo y "entrar" al módulo los marca como leídos', async () => {
    await admin.post('/api/notificaciones/leidas'); // empieza sin pendientes
    const k = Date.now();
    await notif.crear({ tipo: 'renovacion', titulo: 'Renovó', opcion: 'pagos', enlace: '/pagos', clave: `mod-a-${k}` });
    await notif.crear({ tipo: 'pedido', titulo: 'Pedido 1', opcion: 'tienda_online', enlace: '/tienda_online', clave: `mod-b-${k}` });
    await notif.crear({ tipo: 'pedido', titulo: 'Pedido 2', opcion: 'tienda_online', enlace: '/tienda_online?ver=2', clave: `mod-c-${k}` });
    const d = (await admin.get('/api/notificaciones')).datos;
    assert.equal(d.por_modulo.pagos, 1);
    assert.equal(d.por_modulo.tienda_online, 2, 'cuenta también los enlaces con ?');
    const r = await admin.post('/api/notificaciones/modulo/leidas', { modulo: 'tienda_online' });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal(r.datos.por_modulo.tienda_online, undefined, 'ya no tiene pendientes');
    assert.equal(r.datos.por_modulo.pagos, 1, 'los de otros módulos siguen');
    // Un nombre raro no rompe nada
    assert.equal((await admin.post('/api/notificaciones/modulo/leidas', { modulo: "x'; DROP TABLE x" })).status, 200);
  });
});
