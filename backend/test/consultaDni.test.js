// Consulta de DNI con varios proveedores (Factiliza, Apisperu, Decolecta), memoria de DNI consultados y nombre
// validado con RENIEC que no se puede cambiar. Los proveedores se simulan: nunca se gastan consultas reales.
const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx, admin, plan;
const original = global.fetch;
let llamadas = [];
let respuestas = {}; // proveedor -> { status, body }
const proveedorDe = (url) => (url.includes('factiliza') ? 'factiliza' : url.includes('apisperu') ? 'apisperu' : url.includes('decolecta') ? 'decolecta' : null);

const dniNuevo = () => String(41000000 + Math.floor(Math.random() * 999999));
const TOKENS = ['FACTILIZA_TOKEN', 'APISPERU_TOKEN', 'DECOLECTA_TOKEN', 'DNI_PROVEEDORES'];
const guardados = {};

before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  [[plan]] = await ctx.pool.query("SELECT nombre FROM membresias WHERE estado = 'Activo' LIMIT 1");
  TOKENS.forEach(k => { guardados[k] = process.env[k]; });
  global.fetch = async (url, op) => {
    const p = proveedorDe(String(url));
    if (!p) return original(url, op);
    llamadas.push(p);
    const r = respuestas[p] || { status: 500, body: {} };
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
  };
});
after(async () => {
  global.fetch = original;
  TOKENS.forEach(k => { if (guardados[k] === undefined) delete process.env[k]; else process.env[k] = guardados[k]; });
  await ctx.pool.query("DELETE FROM dni_verificados WHERE documento LIKE '41%'");
  await ctx.cerrar();
});
beforeEach(() => {
  llamadas = [];
  respuestas = {};
  process.env.FACTILIZA_TOKEN = 'f'; process.env.APISPERU_TOKEN = 'a'; process.env.DECOLECTA_TOKEN = 'd';
  delete process.env.DNI_PROVEEDORES;
});

const factiliza = (fecha) => ({ status: 200, body: { success: true, data: { numero: 'x', nombres: 'maría  josé', apellido_paterno: 'quispe', apellido_materno: 'huamán', fecha_nacimiento: fecha } } });
const apisperu = { status: 200, body: { dni: 'x', nombres: 'ANA LUCIA', apellidoPaterno: 'ROJAS', apellidoMaterno: 'PEREZ' } };

describe('Consulta de DNI', () => {
  it('Factiliza primero: trae nombre y fecha de nacimiento; el DNI queda en memoria y no se vuelve a consultar', async () => {
    respuestas.factiliza = factiliza('15/03/1998');
    const dni = dniNuevo();
    const r = await admin.get(`/api/consultas/dni/${dni}`);
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal(r.datos.nombre_completo, 'MARÍA JOSÉ QUISPE HUAMÁN');
    assert.equal(r.datos.fecha_nacimiento, '1998-03-15');
    assert.equal(r.datos.proveedor, 'factiliza');
    assert.deepEqual(llamadas, ['factiliza']);

    llamadas = [];
    const otra = await admin.get(`/api/consultas/dni/${dni}`);
    assert.equal(otra.datos.desde_memoria, true);
    assert.equal(otra.datos.fecha_nacimiento, '1998-03-15');
    assert.deepEqual(llamadas, [], 'no gasta otra consulta');
  });

  it('si un proveedor agotó su cuota, pasa al siguiente', async () => {
    respuestas.factiliza = { status: 429, body: { message: 'limite' } };
    respuestas.apisperu = apisperu;
    const r = await admin.get(`/api/consultas/dni/${dniNuevo()}`);
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal(r.datos.nombre_completo, 'ANA LUCIA ROJAS PEREZ');
    assert.equal(r.datos.fecha_nacimiento, null, 'Apisperu no trae la fecha');
    assert.deepEqual(llamadas, ['factiliza', 'apisperu']);
  });

  it('un DNI que no existe no gasta consultas en los demás proveedores', async () => {
    respuestas.factiliza = { status: 404, body: { success: false, message: 'No encontrado' } };
    respuestas.apisperu = apisperu;
    const r = await admin.get(`/api/consultas/dni/${dniNuevo()}`);
    assert.equal(r.status, 404);
    assert.deepEqual(llamadas, ['factiliza']);
  });

  it('un DNI que no existe no se vuelve a consultar el mismo día', async () => {
    respuestas.factiliza = { status: 404, body: { success: false } };
    const dni = dniNuevo();
    assert.equal((await admin.get(`/api/consultas/dni/${dni}`)).status, 404);
    llamadas = [];
    const otra = await admin.get(`/api/consultas/dni/${dni}`);
    assert.equal(otra.status, 404);
    assert.match(otra.datos.error, /no existe/);
    assert.deepEqual(llamadas, [], 'no gasta otra consulta');
  });

  it('si el DNI ya es de una clienta, avisa sin gastar consulta', async () => {
    const c = await ctx.crearClienta();
    const [[fila]] = await ctx.pool.query('SELECT documento, nombre FROM clientes WHERE id = ?', [c.id]);
    respuestas.factiliza = factiliza('1990-01-01');
    const r = await admin.get(`/api/consultas/dni/${fila.documento}`);
    assert.equal(r.status, 409);
    assert.equal(r.datos.ya_inscrita, true);
    assert.equal(r.datos.cliente_id, c.id);
    assert.equal(r.datos.nombre, fila.nombre);
    assert.deepEqual(llamadas, []);
  });

  it('una ex clienta (dada de baja) trae sus datos guardados para autollenar, sin gastar consulta', async () => {
    const c = await ctx.crearClienta({ conMembresia: true });
    const correo = `exclienta.${c.dni}@gmail.com`;
    await ctx.pool.query("UPDATE clientes SET estado = 'Eliminado', telefono = '987111222', correo = ?, direccion = 'Av. Vuelve 1' WHERE id = ?", [correo, c.id]);
    respuestas.factiliza = factiliza('1990-01-01');
    const r = await admin.get(`/api/consultas/dni/${c.dni}`);
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal(r.datos.ex_clienta, true);
    assert.equal(r.datos.telefono, '987111222');
    assert.equal(r.datos.correo, correo);
    assert.ok(r.datos.membresia, 'trae su última membresía');
    assert.deepEqual(llamadas, [], 'no gastó consulta');
  });

  it('la clienta inscrita trae el resumen (DNI, celular, correo y membresía)', async () => {
    const c = await ctx.crearClienta({ conMembresia: true });
    const r = await admin.get(`/api/consultas/dni/${c.dni}`);
    assert.equal(r.status, 409);
    assert.equal(r.datos.documento, c.dni);
    assert.equal(r.datos.estado_membresia, 'Activa');
    assert.ok(r.datos.vence);
  });

  it('solo usa los proveedores con token y respeta el orden elegido; sin ninguno avisa', async () => {
    delete process.env.FACTILIZA_TOKEN;
    process.env.DNI_PROVEEDORES = 'decolecta,apisperu';
    respuestas.decolecta = { status: 200, body: { first_name: 'LUZ', first_last_name: 'VEGA', second_last_name: 'SOTO', document_number: 'x' } };
    const r = await admin.get(`/api/consultas/dni/${dniNuevo()}`);
    assert.equal(r.datos.nombre_completo, 'LUZ VEGA SOTO');
    assert.deepEqual(llamadas, ['decolecta']);

    delete process.env.APISPERU_TOKEN; delete process.env.DECOLECTA_TOKEN;
    assert.equal((await admin.get(`/api/consultas/dni/${dniNuevo()}`)).status, 503);
  });

  it('si todos fallan, pide escribir el nombre a mano', async () => {
    respuestas = { factiliza: { status: 401, body: {} }, apisperu: { status: 500, body: {} }, decolecta: { status: 429, body: {} } };
    const r = await admin.get(`/api/consultas/dni/${dniNuevo()}`);
    assert.equal(r.status, 502);
    assert.match(r.datos.error, /a mano/);
    assert.deepEqual(llamadas, ['factiliza', 'apisperu', 'decolecta']);
  });

  it('una fecha inválida o futura no se usa', async () => {
    respuestas.factiliza = factiliza('2999-01-01');
    const r = await admin.get(`/api/consultas/dni/${dniNuevo()}`);
    assert.equal(r.datos.fecha_nacimiento, null);
  });
});

describe('Nombre validado con RENIEC', () => {
  it('al inscribir, el servidor usa el nombre y la fecha oficiales aunque se manden otros', async () => {
    respuestas.factiliza = factiliza('1990-07-20');
    const dni = dniNuevo();
    await admin.get(`/api/consultas/dni/${dni}`);
    const r = await admin.post('/api/inscripcion', {
      acepta_terminos: true, documento: dni, nombre: 'Nombre Cambiado', fecha_nacimiento: '2001-01-01',
      membresia_tipo: plan.nombre, metodo_pago: 'Efectivo'
    });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const [[c]] = await ctx.pool.query("SELECT id, nombre, nombre_verificado, DATE_FORMAT(fecha_nacimiento, '%Y-%m-%d') AS nac FROM clientes WHERE documento = ?", [dni]);
    assert.equal(c.nombre, 'MARÍA JOSÉ QUISPE HUAMÁN');
    assert.equal(c.nac, '1990-07-20');
    assert.equal(c.nombre_verificado, 1);

    // Editar: el nombre no se puede cambiar; lo demás sí
    const cambio = await admin.put(`/api/clientes/${c.id}`, { documento: dni, nombre: 'Otra Persona', telefono: '987654321' });
    assert.equal(cambio.status, 400);
    assert.match(cambio.datos.error, /validado con RENIEC/);
    const ok = await admin.put(`/api/clientes/${c.id}`, { documento: dni, nombre: 'MARÍA JOSÉ QUISPE HUAMÁN', telefono: '987654321' });
    assert.equal(ok.status, 200, JSON.stringify(ok.datos));

    // Cambiar el DNI por uno no consultado libera el nombre
    const otroDni = dniNuevo();
    const libre = await admin.put(`/api/clientes/${c.id}`, { documento: otroDni, nombre: 'Nombre Libre', telefono: '987654321' });
    assert.equal(libre.status, 200, JSON.stringify(libre.datos));
    const [[d]] = await ctx.pool.query('SELECT nombre, nombre_verificado FROM clientes WHERE id = ?', [c.id]);
    assert.deepEqual([d.nombre, d.nombre_verificado], ['Nombre Libre', 0]);
    await ctx.pool.query("UPDATE clientes SET estado = 'Eliminado' WHERE id = ?", [c.id]);
  });

  it('sin consulta previa, el nombre escrito a mano se guarda y se puede editar', async () => {
    const dni = dniNuevo();
    const r = await admin.post('/api/inscripcion', {
      acepta_terminos: true, documento: dni, nombre: 'Escrita A Mano', fecha_nacimiento: '1995-05-05',
      membresia_tipo: plan.nombre, metodo_pago: 'Efectivo'
    });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const [[c]] = await ctx.pool.query('SELECT id, nombre, nombre_verificado FROM clientes WHERE documento = ?', [dni]);
    assert.deepEqual([c.nombre, c.nombre_verificado], ['Escrita A Mano', 0]);
    assert.equal((await admin.put(`/api/clientes/${c.id}`, { documento: dni, nombre: 'Escrita Corregida' })).status, 200);
    await ctx.pool.query("UPDATE clientes SET estado = 'Eliminado' WHERE id = ?", [c.id]);
  });
});

describe('DNI consultados que no se usan (Ley 29733, menores de edad)', () => {
  it('a los 30 días se borran los que no quedaron como clienta, apoderado ni repartidor', async () => {
    const svc = require('../src/services/consultaDniService');
    const guardar = (dni, dias) => ctx.pool.query(
      `INSERT INTO dni_verificados (documento, nombres, apellido_paterno, apellido_materno, nombre_completo, proveedor, consultado_en)
       VALUES (?, 'MENOR', 'DE', 'PRUEBA', 'MENOR DE PRUEBA', 'factiliza', NOW() - INTERVAL ? DAY)`, [dni, dias]);
    const [viejo, reciente, deClienta, deApoderado] = [dniNuevo(), dniNuevo(), dniNuevo(), dniNuevo()];
    await guardar(viejo, 31); await guardar(reciente, 5); await guardar(deClienta, 40); await guardar(deApoderado, 40);
    const c = await ctx.crearClienta();
    await ctx.pool.query('UPDATE clientes SET documento = ?, apoderado_documento = ? WHERE id = ?', [deClienta, deApoderado, c.id]);

    assert.ok(await svc.borrarConsultasSinUso() >= 1);
    const [quedan] = await ctx.pool.query('SELECT documento FROM dni_verificados WHERE documento IN (?, ?, ?, ?)', [viejo, reciente, deClienta, deApoderado]);
    assert.deepEqual(quedan.map(f => f.documento).sort(), [reciente, deClienta, deApoderado].sort());
    await ctx.pool.query("UPDATE clientes SET estado = 'Eliminado' WHERE id = ?", [c.id]);
  });
});
