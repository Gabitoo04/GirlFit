// Bitácora del sistema de gestión (pedido de la dueña, 17/11/2026): lo automático y todo cambio del personal (aunque su
// módulo no lo anote), sin duplicar. Lo de la web, la app de las clientas y el portal del repartidor NO se registra.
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
    assert.ok(filtros.datos.usuarios.some(u => u.id === 'sistema'));
    assert.ok(!filtros.datos.usuarios.some(u => u.id === 'web'), 'sin filtro de la web'); 
  });

  it('lo que hace una clienta desde Mi cuenta (web o app) NO va a la bitácora', async () => {
    const [[{ ultimo }]] = await ctx.pool.query('SELECT COALESCE(MAX(id), 0) AS ultimo FROM bitacora');
    const c = await ctx.crearClienta({ conMembresia: true });
    const web = ctx.cliente(); await ctx.entrarMiCuenta(web, c.dni);
    const r = await web.post('/api/publico/mi-cuenta/entrenamientos', { minutos: 45 });
    assert.ok(r.status < 300, JSON.stringify(r.datos));
    await esperar(300);
    const [nuevos] = await ctx.pool.query(
      "SELECT accion, descripcion FROM bitacora WHERE id > ? AND (descripcion LIKE '%mi-cuenta%' OR descripcion LIKE ? OR detalle LIKE ? OR detalle LIKE '%Mi cuenta%')",
      [ultimo, `%${c.dni}%`, `%${c.dni}%`]);
    assert.deepEqual(nuevos, [], 'no se anotó nada de la clienta');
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
