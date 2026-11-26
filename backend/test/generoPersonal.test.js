// Género del personal (pedido del usuario): hay entrenadores y un recepcionista hombres. El personal guarda su género
// y la app de la clienta dice "tu entrenador" o "tu entrenadora" según quién le armó la rutina.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { iniciar } = require('./helpers/entorno');

let ctx, admin;
before(async () => { ctx = await iniciar(); admin = await ctx.cliente().login('admin'); });
after(() => ctx.cerrar());

const datos = (extra = {}) => ({ nombre: 'Carlos Entrenador Paz', correo: `genero.${crypto.randomBytes(4).toString('hex')}@gmail.com`, password: 'ClaveGenero2026', perfil: 'Entrenadora', ...extra });

describe('Género del personal', () => {
  it('se guarda, se valida y la rutina de la clienta dice quién se la armó', async () => {
    const r = await admin.post('/api/usuarios', datos({ genero: 'Masculino' }));
    assert.equal(r.status, 201, JSON.stringify(r.datos));
    const id = r.datos.data.id;
    const lista = (await admin.get('/api/usuarios')).datos;
    const u = (Array.isArray(lista) ? lista : lista.data || lista.filas).find(x => x.id === id);
    assert.equal(u.genero, 'Masculino');
    // Sin indicar: Femenino. Inválido: 400
    const otra = await admin.post('/api/usuarios', datos());
    const lista2 = (await admin.get('/api/usuarios')).datos;
    assert.equal((Array.isArray(lista2) ? lista2 : lista2.data || lista2.filas).find(x => x.id === otra.datos.data.id).genero, 'Femenino');
    assert.equal((await admin.post('/api/usuarios', datos({ genero: 'Otro' }))).status, 400);
    // Editar
    const original = (Array.isArray(lista2) ? lista2 : lista2.data || lista2.filas).find(x => x.id === otra.datos.data.id);
    const ed = await admin.put(`/api/usuarios/${original.id}`, { nombre: original.nombre, correo: original.correo, perfil: original.perfil, estado: 'Activo', genero: 'Masculino', password: '' });
    assert.equal(ed.status, 200, JSON.stringify(ed.datos));
    const [[g]] = await ctx.pool.query('SELECT genero FROM usuarios WHERE id = ?', [original.id]);
    assert.equal(g.genero, 'Masculino');

    // La sesión del panel trae el género (para el menú: "Entrenador")
    const me = await admin.get('/api/session');
    assert.ok(['Femenino', 'Masculino'].includes((me.datos.user || {}).genero), JSON.stringify(me.datos));

    // Rutina asignada por él: Mi cuenta dice quién la armó y con su género
    const c = await ctx.crearClienta({ conMembresia: true });
    const [rut] = await ctx.pool.query("INSERT INTO rutinas (nombre, dias_semana, ejercicios) VALUES ('Fuerza prueba', 'Lunes y jueves', 'Sentadilla')");
    await ctx.pool.query("INSERT INTO cliente_rutinas (cliente_id, rutina_id, asignado_por, desde) VALUES (?, ?, ?, CURDATE())", [c.id, rut.insertId, id]);
    const resumen = await require('../src/services/miCuentaService').resumen(c.id);
    assert.deepEqual(resumen.rutina.entrenador, { nombre: 'Carlos', genero: 'Masculino' });
  });
});
