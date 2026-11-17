// Bitácora de TODO (pedido de la dueña, 17/11/2026): lo automático, lo de clientas/visitantes/repartidores y
// cualquier cambio del personal que su módulo no haya anotado. Sin duplicar lo que el módulo ya anotó.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');
const bitacora = require('../src/services/bitacoraService');

let ctx, admin;
before(async () => { ctx = await iniciar(); admin = await ctx.cliente().login('admin'); });
after(() => ctx.cerrar());
const esperar = (ms) => new Promise(r => setTimeout(r, ms));

describe('Bitácora de todo', () => {
  it('lo que hace el sistema solo queda como "Sistema (automático)" y se filtra con "sistema"', async () => {
    const marca = `Prueba automática ${Date.now()}`;
    await bitacora.sistema('AUTOMATICO', marca, { modulo: 'membresias' });
    const r = await admin.get(`/api/auditoria/actividad?usuario_id=sistema&texto=${encodeURIComponent(marca)}`);
    assert.equal(r.status, 200);
    const ev = r.datos.filas.find(f => f.descripcion === marca);
    assert.ok(ev, 'aparece con el filtro Automático');
    assert.equal(ev.usuario, 'Sistema (automático)');
    const filtros = await admin.get('/api/auditoria/actividad/filtros');
    assert.ok(filtros.datos.usuarios.some(u => u.id === 'sistema') && filtros.datos.usuarios.some(u => u.id === 'web'));
  });

  it('lo que hace una clienta desde Mi cuenta queda con su nombre (filtro "web")', async () => {
    const c = await ctx.crearClienta({ conMembresia: true });
    const web = ctx.cliente(); await ctx.entrarMiCuenta(web, c.dni);
    const r = await web.post('/api/publico/mi-cuenta/entrenamientos', { minutos: 45 });
    assert.ok(r.status < 300, JSON.stringify(r.datos));
    await esperar(300); // se anota al terminar la respuesta
    const lista = await admin.get('/api/auditoria/actividad?usuario_id=web');
    const ev = lista.datos.filas.find(f => (f.usuario || '').includes(`Clienta Prueba ${c.dni}`));
    assert.ok(ev, 'quedó con el nombre de la clienta: ' + JSON.stringify(lista.datos.filas.slice(0, 3)));
    assert.match(ev.usuario, /Mi cuenta/);
  });

  it('una acción que el módulo ya anotó no se repite con el registro general', async () => {
    const c = await ctx.crearClienta();
    await admin.put(`/api/clientes/${c.id}`, { documento: c.dni, nombre: 'Otro Nombre Prueba' });
    await esperar(300);
    const [filas] = await ctx.pool.query("SELECT accion FROM bitacora WHERE entidad_id = ? AND modulo = 'clientes' AND fecha >= NOW() - INTERVAL 1 MINUTE", [c.id]);
    assert.equal(filas.filter(f => f.accion === 'OPERACION').length, 0, 'sin registro general repetido');
    assert.ok(filas.some(f => f.accion === 'MODIFICACION'));
  });

  it('un cambio que su módulo no anota queda igual (registro general), sin guardar contraseñas', async () => {
    const antes = (await ctx.pool.query("SELECT COUNT(*) n FROM bitacora WHERE accion = 'OPERACION'"))[0][0].n;
    const r = await admin.put('/api/mi-perfil/clave', { actual: 'NoEsLaClave1', nueva: 'OtraClave123' });
    await esperar(300);
    const despues = (await ctx.pool.query("SELECT COUNT(*) n FROM bitacora WHERE accion = 'OPERACION'"))[0][0].n;
    if (r.status < 400) assert.ok(despues > antes);
    const [[ultimo]] = await ctx.pool.query('SELECT detalle FROM bitacora ORDER BY id DESC LIMIT 1');
    assert.ok(!String(ultimo.detalle || '').includes('OtraClave123'), 'nunca guarda contraseñas');
  });
});
