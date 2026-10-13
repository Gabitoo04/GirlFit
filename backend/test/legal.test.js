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
    const r = await admin.post('/api/inscripcion', { acepta_terminos: true, fecha_nacimiento: '1995-05-05',  documento: String(75000000 + Math.floor(Math.random() * 999999)), nombre: 'Clienta Terminos', membresia_tipo: plan.nombre, metodo_pago: 'Efectivo' });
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

describe('Contrato: términos obligatorios, menores y datos del negocio', () => {
  const dni = () => String(77000000 + Math.floor(Math.random() * 999999));
  const hace = (anios) => { const d = new Date(); d.setFullYear(d.getFullYear() - anios); d.setDate(d.getDate() - 1); return d.toLocaleDateString('en-CA'); };
  let plan;
  before(async () => { [[plan]] = await ctx.pool.query("SELECT id, nombre FROM membresias WHERE estado = 'Activo' LIMIT 1"); });

  it('en recepción no se inscribe sin aceptar los términos ni sin fecha de nacimiento', async () => {
    const base = { documento: dni(), nombre: 'Clienta Contrato', membresia_tipo: plan.nombre, metodo_pago: 'Efectivo' };
    const sinTerminos = await admin.post('/api/inscripcion', { ...base, fecha_nacimiento: hace(30) });
    assert.equal(sinTerminos.status, 400);
    assert.match(sinTerminos.datos.error, /términos/);
    assert.equal((await admin.post('/api/inscripcion', { ...base, acepta_terminos: true })).status, 400, 'sin fecha de nacimiento');
  });

  it('una menor sin biometría igual necesita a su apoderado, que queda en su ficha', async () => {
    const base = { documento: dni(), nombre: 'Menor Sin Biometria', membresia_tipo: plan.nombre, metodo_pago: 'Efectivo', acepta_terminos: true, fecha_nacimiento: hace(15) };
    const sin = await admin.post('/api/inscripcion', base);
    assert.equal(sin.status, 400);
    assert.match(sin.datos.error, /padre, madre o tutor/);
    const con = await admin.post('/api/inscripcion', { ...base, apoderado_nombre: 'Carmen Ruiz Soto', apoderado_documento: '40123456', apoderado_parentesco: 'Madre' });
    assert.equal(con.status, 200, JSON.stringify(con.datos));
    const [[c]] = await ctx.pool.query('SELECT apoderado_nombre, apoderado_parentesco, consentimiento_biometrico FROM clientes WHERE id = ?', [con.datos.cliente_id]);
    assert.deepEqual([c.apoderado_nombre, c.apoderado_parentesco, c.consentimiento_biometrico], ['Carmen Ruiz Soto', 'Madre', 0]);
  });

  it('en la web una menor no puede inscribirse ni pagar (se le indica ir a la sede)', async () => {
    const r = await web.post('/api/publico/inscripcion', { documento: dni(), nombre: 'Menor Web', telefono: '912345678', correo: `menor${Date.now()}@gmail.com`, plan_id: plan.id, acepta_terminos: true, fecha_nacimiento: hace(16), token: 'x', clave: `menor-${Date.now()}` });
    assert.equal(r.status, 400);
    assert.match(r.datos.error, /sede/);
    assert.equal((await web.post('/api/publico/inscripcion', { documento: dni(), nombre: 'Sin Fecha', telefono: '912345678', correo: `sinfecha${Date.now()}@gmail.com`, plan_id: plan.id, acepta_terminos: true, token: 'x', clave: `sf-${Date.now()}` })).status, 400);
  });

  it('Configuración -> Datos del Gimnasio: valida el RUC y los textos legales usan los datos guardados', async () => {
    assert.equal((await web.get('/api/empresa')).status, 401, 'sin sesión');
    assert.equal((await admin.get('/api/empresa')).datos.ejemplo, true, 'sin configurar: datos de ejemplo');
    const datos = { razon_social: 'Inversiones Girl Fit E.I.R.L.', ruc: '20512345678', direccion: 'Jr. Real 456, Huancayo', telefono: '+51 987 654 321', correo: 'contacto@girlfit.pe' };
    assert.equal((await admin.put('/api/empresa', { ...datos, ruc: '123' })).status, 400);
    assert.equal((await admin.put('/api/empresa', { ...datos, ruc: '30512345678' })).status, 400, 'RUC que no empieza con 10/15/17/20');
    assert.equal((await web.put('/api/empresa', datos)).status, 401);
    assert.equal((await admin.put('/api/empresa', datos)).status, 200);
    const pub = (await web.get('/api/publico/legal')).datos;
    assert.equal(pub.empresa.ruc, '20512345678');
    assert.match(JSON.stringify(pub.terminos), /Inversiones Girl Fit E\.I\.R\.L\., RUC 20512345678/);
  });
});
