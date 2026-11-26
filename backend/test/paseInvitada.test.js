// Pase de invitada: se pide en la web con el correo verificado (uno por persona, no para socias), recepción marca su
// ingreso solo ese día, al día siguiente le llega la oferta y al inscribirse con su DNI el descuento sale solo.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { iniciar } = require('./helpers/entorno');

let ctx, admin, web, plan;
before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  web = ctx.cliente();
  [[plan]] = await ctx.pool.query("SELECT id, nombre, precio FROM membresias WHERE estado = 'Activo' ORDER BY id LIMIT 1");
  await admin.put('/api/comunidad/pases/config', { activo: true, descuento: '20' });
});
after(() => ctx.cerrar());

const hoy = () => require('../src/utils/constantes').fechaLocal();
const sumar = (f, n) => require('../src/utils/constantes').sumarDias(f, n);
async function verificar(correo) {
  await web.post('/api/publico/correo/codigo', { correo });
  return (await web.post('/api/publico/correo/verificar', { correo, codigo: '123456' })).datos.verificacion;
}
async function pedir(extra = {}) {
  const correo = extra.correo || `pase.${crypto.randomBytes(4).toString('hex')}@gmail.com`;
  const dni = extra.documento || String(77100000 + Math.floor(Math.random() * 899999));
  const cel = extra.telefono || '9' + String(10000000 + Math.floor(Math.random() * 89999999));
  const r = await web.post('/api/publico/pase', { documento: dni, nombres: 'Invitada', apellidos: 'De Prueba Paz', telefono: cel, correo, fecha_visita: hoy(), verificacion: await verificar(correo), ...extra });
  return { r, dni, correo, cel };
}

describe('Pase de invitada', () => {
  it('se pide una vez por persona, no lo piden socias y recepción marca su ingreso solo ese día', async () => {
    assert.equal((await web.get('/api/publico/pase')).datos.activo, true);
    const { r, dni, correo } = await pedir();
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    // Otra vez con el mismo DNI o correo: no
    const repetido = (await pedir({ documento: dni })).r; assert.equal(repetido.status, 400, JSON.stringify(repetido.datos));
    assert.ok([400, 403, 409].includes((await pedir({ correo })).r.status), 'el mismo correo no pide otro pase');
    // Fecha fuera de rango
    assert.equal((await pedir({ fecha_visita: sumar(hoy(), 9) })).r.status, 400);
    // Socia: no
    const socia = await ctx.crearClienta({ conMembresia: true });
    assert.match((await pedir({ documento: socia.dni })).r.datos.error, /todavía no es socia/);

    const lista = (await admin.get('/api/comunidad/pases')).datos;
    const p = lista.filas.find(f => f.documento === dni);
    assert.deepEqual([p.estado, p.es_hoy], ['Reservado', true]);
    assert.equal((await admin.post(`/api/comunidad/pases/${p.id}/usar`)).status, 200);
    assert.equal((await admin.post(`/api/comunidad/pases/${p.id}/usar`)).status, 409, 'una sola vez');

    // Pase para mañana: hoy no se puede usar
    const otro = await pedir({ fecha_visita: sumar(hoy(), 1) });
    const p2 = (await admin.get(`/api/comunidad/pases?q=${otro.dni}`)).datos.filas[0];
    const r2 = await admin.post(`/api/comunidad/pases/${p2.id}/usar`);
    assert.equal(r2.status, 409);
    assert.match(r2.datos.error, /Su pase es para el/);
  });

  it('al día siguiente llega la oferta y al inscribirse con su DNI el descuento sale solo', async () => {
    const { r, dni } = await pedir();
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const p = (await admin.get(`/api/comunidad/pases?q=${dni}`)).datos.filas[0];
    await admin.post(`/api/comunidad/pases/${p.id}/usar`);
    // Pasó un día: la tarea de cada hora envía la oferta (48 horas)
    await ctx.pool.query('UPDATE pases_invitada SET usado_en = NOW() - INTERVAL 1 DAY WHERE id = ?', [p.id]);
    await require('../src/services/pasesService').enviarOfertas();
    const [[con]] = await ctx.pool.query('SELECT oferta_enviada_en, oferta_hasta, descuento FROM pases_invitada WHERE id = ?', [p.id]);
    assert.ok(con.oferta_enviada_en && con.oferta_hasta);
    assert.equal(Number(con.descuento), 20);
    // Recepción ve el descuento al escribir su DNI
    assert.equal((await admin.get(`/api/comunidad/pases/oferta/${dni}`)).datos.oferta.descuento, 20);
    // Se inscribe en recepción: paga el precio menos 20
    const ins = await admin.post('/api/inscripcion', { acepta_terminos: true, documento: dni, nombre: 'Invitada De Prueba Paz', fecha_nacimiento: '1995-04-04', membresia_tipo: plan.nombre, metodo_pago: 'Efectivo' });
    assert.equal(ins.status, 200, JSON.stringify(ins.datos));
    const [[pago]] = await ctx.pool.query('SELECT p.monto FROM pagos p JOIN clientes c ON c.id = p.cliente_id WHERE c.documento = ?', [dni]);
    assert.equal(Number(pago.monto), Math.round((Number(plan.precio) - 20) * 100) / 100);
    const [[pase]] = await ctx.pool.query('SELECT cliente_id FROM pases_invitada WHERE id = ?', [p.id]);
    assert.ok(pase.cliente_id, 'queda marcada como inscrita');
    // La oferta ya no vale de nuevo
    assert.equal((await admin.get(`/api/comunidad/pases/oferta/${dni}`)).datos.oferta, null);
  });
});
