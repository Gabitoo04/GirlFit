// Términos y condiciones versionados, Política de privacidad y Libro de Reclamaciones virtual.
// Los correos no salen (CORREO_SIMULADO=1): quedan en emailService.enviados.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');
const emailService = require('../src/services/emailService');
const legal = require('../src/services/legalService');
const { sumarDiasHabiles } = require('../src/services/reclamacionService');

let ctx, admin, recepcion, web;
before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  recepcion = await ctx.cliente().login('recepcion');
  web = ctx.cliente();
});
after(() => ctx.cerrar());

const correoNuevo = () => `reclamo${Date.now()}${Math.floor(Math.random() * 1000)}@prueba.com`;
const hoja = (extra = {}) => ({
  tipo: 'Reclamo', nombre: 'Lucía Reclamante', documento_tipo: 'DNI', documento: '45678912', domicilio: 'Av. Prueba 123, Lima',
  telefono: '987654321', correo: correoNuevo(), bien_tipo: 'Servicio', monto: '100.00', bien_descripcion: 'Membresía mensual',
  detalle: 'La máquina de cardio estuvo malograda toda la semana.', pedido: 'Que me extiendan la membresía una semana.', acepta: true, ...extra
});

describe('Términos y privacidad', () => {
  it('la web publica los textos con versión, datos del negocio y sin cláusulas que liberen al gimnasio de su culpa', async () => {
    const r = await web.get('/api/publico/legal');
    assert.equal(r.status, 200);
    assert.equal(r.datos.version, legal.VERSION);
    assert.ok(r.datos.empresa.ruc && r.datos.terminos.length >= 10 && r.datos.privacidad.length >= 5);
    const todo = JSON.stringify(r.datos);
    assert.match(todo, /IGV/, 'precios con IGV');
    assert.match(todo, /Libro de Reclamaciones/);
    assert.doesNotMatch(todo, /no se hace responsable|Libero expresa/i, 'cláusulas abusivas (Ley 29571 art. 50)');
  });

  it('la clienta inscrita guarda la versión de los términos que aceptó', async () => {
    const [[plan]] = await ctx.pool.query("SELECT nombre FROM membresias WHERE estado = 'Activo' LIMIT 1");
    const r = await admin.post('/api/inscripcion', { documento: String(75000000 + Math.floor(Math.random() * 999999)), nombre: 'Clienta Terminos', membresia_tipo: plan.nombre, metodo_pago: 'Efectivo' });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const [[c]] = await ctx.pool.query('SELECT terminos_version, terminos_aceptados_en FROM clientes WHERE id = ?', [r.datos.cliente_id]);
    assert.equal(c.terminos_version, legal.VERSION);
    assert.ok(c.terminos_aceptados_en);
  });
});

describe('Libro de Reclamaciones', () => {
  it('15 días hábiles: sin contar sábados ni domingos', () => {
    assert.equal(sumarDiasHabiles('2026-10-09', 15), '2026-10-30'); // viernes -> viernes 3 semanas después
    assert.equal(sumarDiasHabiles('2026-10-10', 1), '2026-10-12'); // sábado -> lunes
  });

  it('valida la hoja: tipo, documento, correo, apoderado de menores y confirmación', async () => {
    const enviar = (d) => web.post('/api/publico/reclamaciones', d);
    assert.equal((await enviar(hoja({ tipo: 'Otro' }))).status, 400);
    assert.equal((await enviar(hoja({ documento: '123' }))).status, 400);
    assert.equal((await enviar(hoja({ correo: 'no-es-correo' }))).status, 400);
    assert.equal((await enviar(hoja({ menor: true }))).status, 400, 'menor sin padre/madre/tutor');
    assert.equal((await enviar(hoja({ acepta: false }))).status, 400);
    assert.equal((await enviar(hoja({ detalle: '<script>'.repeat(300) }))).status, 400, 'detalle muy largo');
  });

  it('registra la hoja con código correlativo, envía la copia y el personal la responde una sola vez', async () => {
    const datos = hoja({ tipo: 'Queja', documento_tipo: 'CE', documento: 'ab123456', menor: true, apoderado: 'María Madre' });
    const r = await web.post('/api/publico/reclamaciones', datos);
    assert.equal(r.status, 201, JSON.stringify(r.datos));
    assert.match(r.datos.codigo, new RegExp(`^LR-${new Date().getFullYear()}-\\d{6}$`));
    assert.ok(r.datos.fecha_limite > new Date().toLocaleDateString('en-CA'));
    await new Promise(res => setTimeout(res, 50)); // el correo sale en segundo plano
    assert.ok((emailService.enviados || []).some(e => e.to === datos.correo && e.subject.includes(r.datos.codigo)), 'copia a la consumidora');

    // Solo con el permiso "reclamaciones" (la recepcionista no lo tiene) y sin sesión, nada
    assert.equal((await recepcion.get('/api/reclamaciones')).status, 403);
    assert.equal((await web.get('/api/reclamaciones')).status, 401);
    const lista = (await admin.get('/api/reclamaciones')).datos;
    const mia = lista.find(h => h.codigo === r.datos.codigo);
    assert.equal(mia.estado, 'Pendiente');
    assert.equal(mia.documento, 'AB123456');
    assert.equal(mia.apoderado, 'María Madre');

    assert.equal((await admin.put(`/api/reclamaciones/${mia.id}/respuesta`, { respuesta: 'ok' })).status, 400, 'respuesta muy corta');
    assert.equal((await recepcion.put(`/api/reclamaciones/${mia.id}/respuesta`, { respuesta: 'Respuesta de quien no tiene permiso.' })).status, 403);
    const resp = await admin.put(`/api/reclamaciones/${mia.id}/respuesta`, { respuesta: 'Revisamos el caso y extendimos tu membresía 7 días. Disculpa las molestias.' });
    assert.equal(resp.status, 200, JSON.stringify(resp.datos));
    assert.ok(emailService.enviados.some(e => e.to === datos.correo && /Respuesta/.test(e.subject)), 'la respuesta le llega por correo');
    assert.equal((await admin.put(`/api/reclamaciones/${mia.id}/respuesta`, { respuesta: 'Otra respuesta distinta a la primera.' })).status, 400, 'no se responde dos veces');
    const [[fila]] = await ctx.pool.query('SELECT estado, respondido_por FROM libro_reclamaciones WHERE id = ?', [mia.id]);
    assert.equal(fila.estado, 'Respondido');
    assert.ok(fila.respondido_por);
  });
});
