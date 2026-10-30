// Relaciones nuevas: rutinas asignadas a clientas, espacios por sede y reclamos vinculados a la socia.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');
const emailService = require('../src/services/emailService');

let ctx, admin, web;
before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  web = ctx.cliente();
});
after(() => ctx.cerrar());

const dniNuevo = () => String(76000000 + Math.floor(Math.random() * 999999));
async function nuevaClienta(nombre) {
  const documento = dniNuevo();
  const correo = `rutina${documento}@prueba.com`;
  const [r] = await ctx.pool.query("INSERT INTO clientes (documento, nombre, correo, estado) VALUES (?, ?, ?, 'Activo')", [documento, nombre, correo]);
  return { id: r.insertId, documento, correo };
}
const ejercicios = JSON.stringify([{ diaSemana: 1, musculos: [{ nombre: 'Pecho', ejercicios: ['Press de banca'] }] }]);

describe('Rutinas asignadas a clientas', () => {
  it('asignar, cambiar (la anterior pasa al historial), terminar y verla en Clientes', async () => {
    const r1 = (await admin.post('/api/rutinas', { nombre: 'Rutina Asignable A', dias_semana: 'Lunes', grupos_musculares: 'Pecho', ejercicios, estado: 'Activa' })).datos;
    const r2 = (await admin.post('/api/rutinas', { nombre: 'Rutina Asignable B', dias_semana: 'Martes', grupos_musculares: 'Espalda', ejercicios: 'Remo con barra', estado: 'Activa' })).datos;
    const c = await nuevaClienta('Clienta Con Rutina');

    // El buscador encuentra a la clienta por DNI
    const busq = (await admin.get(`/api/rutinas/clientas?q=${c.documento}`)).datos;
    assert.equal(busq.length, 1);
    // Rutinas no muestra datos personales: DNI con sus últimos 4 dígitos y sin correo
    assert.equal(busq[0].documento, '••••' + String(c.documento).slice(-4));
    assert.equal(busq[0].correo, undefined);

    // Validaciones
    assert.equal((await admin.post('/api/rutinas/asignaciones', { rutina_id: r1.id, cliente_id: 999999 })).status, 400);
    assert.equal((await admin.post('/api/rutinas/asignaciones', { rutina_id: r1.id, cliente_id: c.id, desde: '2026-02-31' })).status, 400);

    const a1 = await admin.post('/api/rutinas/asignaciones', { rutina_id: r1.id, cliente_id: c.id, observaciones: '3 series de 12' });
    assert.equal(a1.status, 201, JSON.stringify(a1.datos));
    await new Promise(res => setTimeout(res, 50));
    assert.ok((emailService.enviados || []).some(e => e.to === c.correo && e.subject.includes('Rutina Asignable A')), 'le llega la rutina por correo');
    assert.equal((await admin.get('/api/rutinas')).datos.find(r => r.id === r1.id).clientas, 1);
    const enClientes = (await admin.get('/api/clientes')).datos;
    assert.equal((Array.isArray(enClientes) ? enClientes : enClientes.datos).find(x => x.id === c.id).rutina_actual, 'Rutina Asignable A');

    // Otra rutina: la primera queda finalizada (una sola activa)
    assert.equal((await admin.post('/api/rutinas/asignaciones', { rutina_id: r2.id, cliente_id: c.id })).status, 201);
    const historial = (await admin.get(`/api/rutinas/asignaciones?cliente_id=${c.id}`)).datos;
    assert.deepEqual(historial.map(h => [h.rutina, h.estado]).sort(), [['Rutina Asignable A', 'Finalizada'], ['Rutina Asignable B', 'Activa']]);

    // Terminar y eliminar la rutina
    const activa = historial.find(h => h.estado === 'Activa');
    assert.equal((await admin.put(`/api/rutinas/asignaciones/${activa.id}/finalizar`)).status, 200);
    assert.equal((await admin.put(`/api/rutinas/asignaciones/${activa.id}/finalizar`)).status, 400, 'ya estaba finalizada');
    await admin.post('/api/rutinas/asignaciones', { rutina_id: r1.id, cliente_id: c.id });
    await admin.del(`/api/rutinas/${r1.id}`);
    const [[{ n }]] = await ctx.pool.query("SELECT COUNT(*) n FROM cliente_rutinas WHERE rutina_id = ? AND estado = 'Activa'", [r1.id]);
    assert.equal(n, 0, 'al eliminar la rutina se terminan sus asignaciones');
    assert.equal((await admin.post('/api/rutinas/asignaciones', { rutina_id: r1.id, cliente_id: c.id })).status, 400, 'no se asigna una rutina eliminada');
  });

  it('sin sesión no se puede buscar clientas ni asignar', async () => {
    assert.equal((await web.get('/api/rutinas/clientas?q=ab')).status, 401);
    assert.equal((await web.post('/api/rutinas/asignaciones', {})).status, 401);
  });
});

describe('Espacios por sede', () => {
  it('el espacio guarda su sede; la web muestra el nombre (no el id) y una sede inexistente se rechaza', async () => {
    const s = (await admin.post('/api/sedes', { nombre: 'Sede Espacios', direccion: 'Av. 5' })).datos;
    assert.equal((await admin.post('/api/espacios', { nombre: 'Zona X', sede_id: 999999 })).status, 400);
    const e = (await admin.post('/api/espacios', { nombre: 'Zona Sede', sede_id: s.id })).datos;
    const pub = (await web.get('/api/publico/espacios')).datos.find(x => x.id === e.id);
    assert.equal(pub.sede, 'Sede Espacios');
    assert.equal(pub.sede_id, undefined);
    await admin.del(`/api/sedes/${s.id}`);
    assert.equal((await admin.get('/api/espacios')).datos.find(x => x.id === e.id).sede_id, null, 'al eliminar la sede, el espacio queda sin sede');
  });
});

describe('Reclamos de socias', () => {
  it('la hoja se vincula a la socia cuando su DNI está registrado', async () => {
    const c = await nuevaClienta('Socia Reclamante');
    const base = { tipo: 'Queja', nombre: 'Socia Reclamante', documento_tipo: 'DNI', domicilio: 'Av. 1', correo: 'socia.rec@prueba.com', bien_descripcion: 'Membresía', detalle: 'Atención lenta en recepción.', pedido: 'Mejorar la atención.', acepta: true };
    const socia = (await web.post('/api/publico/reclamaciones', { ...base, documento: c.documento })).datos;
    const otra = (await web.post('/api/publico/reclamaciones', { ...base, documento: dniNuevo() })).datos;
    const lista = (await admin.get('/api/reclamaciones')).datos;
    assert.equal(lista.find(h => h.id === socia.id).cliente_id, c.id);
    assert.equal(lista.find(h => h.id === otra.id).cliente_id, null);
  });
});
