// Clases grupales con reservas: horario semanal, reservas desde Mi cuenta, cupos, lista de espera y cancelación.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');
const { fechaLocal, sumarDias } = require('../src/utils/constantes');

let ctx, admin, email;
before(async () => { ctx = await iniciar(); admin = await ctx.cliente().login('admin'); email = require('../src/services/emailService'); });
after(() => ctx.cerrar());

// Fecha de mañana y su día de la semana (1 = lunes ... 7 = domingo)
const manana = sumarDias(fechaLocal(), 1);
const diaDe = (f) => { const [a, m, d] = f.split('-').map(Number); return ((new Date(a, m - 1, d).getDay() + 6) % 7) + 1; };

async function clase(cupos, extra = {}) {
  // confirmar_cruce: las pruebas crean muchas clases a la misma hora a propósito
  const r = await admin.post('/api/clases', { nombre: `Baile ${Date.now()}`, dia_semana: diaDe(manana), hora_inicio: '19:00', duracion_min: 60, cupos, confirmar_cruce: true, ...extra });
  assert.equal(r.status, 200, JSON.stringify(r.datos));
  return r.datos;
}

// Socia con membresía y sesión de Mi cuenta
async function socia({ conMembresia = true } = {}) {
  const c = await ctx.crearClienta({ conMembresia, dias: 30 });
  const correo = `clase.${c.dni}@prueba.com`;
  await ctx.pool.query('UPDATE clientes SET correo = ?, telefono = ? WHERE id = ?', [correo, '9' + c.dni, c.id]);
  const web = ctx.cliente();
  assert.equal((await ctx.entrarMiCuenta(web, c.dni)).status, 200);
  return { ...c, correo, web };
}
const reservar = (s, cl, fecha = manana) => s.web.post('/api/publico/mi-cuenta/reservas', { clase_id: cl.id, fecha });

describe('Clases: horario', () => {
  it('se valida y solo el personal con permiso lo administra', async () => {
    assert.equal((await admin.post('/api/clases', { nombre: 'Yoga', dia_semana: 8, hora_inicio: '07:00', duracion_min: 60, cupos: 10 })).status, 400);
    assert.equal((await admin.post('/api/clases', { nombre: 'Yoga', dia_semana: 1, hora_inicio: '25:00', duracion_min: 60, cupos: 10 })).status, 400);
    assert.equal((await admin.post('/api/clases', { nombre: 'Yoga', dia_semana: 1, hora_inicio: '07:00', duracion_min: 60, cupos: 0 })).status, 400);
    assert.equal((await ctx.cliente().get('/api/clases')).status, 401);
    const c = await clase(10);
    assert.ok((await admin.get('/api/clases')).datos.some(x => x.id === c.id));
    const ses = (await admin.get('/api/clases/sesiones')).datos;
    assert.ok(ses.some(s => s.clase_id === c.id && s.fecha === manana), 'aparece la sesión de mañana');
  });
});

describe('Clases: reservas desde Mi cuenta', () => {
  it('reserva con cupo; llena pasa a lista de espera; al cancelar sube la primera y se le avisa', async () => {
    const cl = await clase(1);
    const a = await socia(), b = await socia(), c = await socia();
    const ra = await reservar(a, cl);
    assert.equal(ra.status, 200, JSON.stringify(ra.datos));
    assert.equal(ra.datos.estado, 'Reservada');
    const rb = await reservar(b, cl);
    assert.equal(rb.datos.estado, 'En espera');
    assert.equal((await reservar(c, cl)).datos.estado, 'En espera');
    assert.equal((await reservar(a, cl)).status, 400, 'no puede reservar dos veces');

    let vista = (await b.web.get('/api/publico/mi-cuenta/clases')).datos.find(s => s.clase_id === cl.id && s.fecha === manana);
    assert.deepEqual([vista.disponibles, vista.en_espera, vista.mi_reserva.estado, vista.mi_reserva.puesto], [0, 2, 'En espera', 1]);

    const cancel = await a.web.post(`/api/publico/mi-cuenta/reservas/${ra.datos.id}/cancelar`, {});
    assert.equal(cancel.status, 200);
    assert.equal(cancel.datos.ascendio, true);
    vista = (await b.web.get('/api/publico/mi-cuenta/clases')).datos.find(s => s.clase_id === cl.id && s.fecha === manana);
    assert.equal(vista.mi_reserva.estado, 'Reservada', 'la primera de la lista sube');
    for (let i = 0; i < 20 && !(email.enviados || []).some(x => x.to === b.correo && /Tienes cupo/.test(x.subject)); i++) await new Promise(ok => setTimeout(ok, 50));
    assert.ok((email.enviados || []).some(x => x.to === b.correo && /Tienes cupo/.test(x.subject)), 'le llega el aviso');
    const vc = (await c.web.get('/api/publico/mi-cuenta/clases')).datos.find(s => s.clase_id === cl.id && s.fecha === manana);
    assert.deepEqual([vc.mi_reserva.estado, vc.mi_reserva.puesto], ['En espera', 1], 'la siguiente pasa al puesto 1');

    const lista = (await admin.get(`/api/clases/${cl.id}/reservas?fecha=${manana}`)).datos;
    assert.deepEqual(lista.map(r => r.estado), ['Reservada', 'En espera']);
  });

  it('sin membresía vigente no reserva; fechas fuera de rango o de otro día tampoco', async () => {
    const cl = await clase(5);
    const s = await socia({ conMembresia: false });
    const r = await reservar(s, cl);
    assert.equal(r.status, 403);
    assert.match(r.datos.error, /membresía vigente/);
    const v = await socia();
    assert.equal((await reservar(v, cl, sumarDias(manana, 1))).status, 400, 'esa clase no se dicta ese día');
    assert.equal((await reservar(v, cl, sumarDias(manana, 35))).status, 400, 'solo los próximos 30 días');
  });

  it('una cuenta no puede reservar ni cancelar por otra; sin sesión, nada', async () => {
    const cl = await clase(5);
    const a = await socia(), b = await socia();
    assert.equal((await a.web.post('/api/publico/mi-cuenta/reservas', { cliente_id: b.id, clase_id: cl.id, fecha: manana })).status, 401);
    const rb = await reservar(b, cl);
    assert.equal((await a.web.post(`/api/publico/mi-cuenta/reservas/${rb.datos.id}/cancelar`, {})).status, 404);
    assert.equal((await ctx.cliente().get('/api/publico/mi-cuenta/clases')).status, 401);
  });

  it('eliminar una clase cancela sus reservas futuras y avisa a las clientas', async () => {
    const cl = await clase(5);
    const a = await socia();
    await reservar(a, cl);
    const r = await admin.del(`/api/clases/${cl.id}`);
    assert.equal(r.status, 200);
    assert.equal(r.datos.reservas_canceladas, 1);
    const [[res]] = await ctx.pool.query('SELECT estado FROM reservas_clases WHERE clase_id = ?', [cl.id]);
    assert.equal(res.estado, 'Cancelada', 'la reserva no se borra: se cancela');
    for (let i = 0; i < 20 && !(email.enviados || []).some(x => x.to === a.correo && /Se canceló/.test(x.subject)); i++) await new Promise(ok => setTimeout(ok, 50));
    assert.ok((email.enviados || []).some(x => x.to === a.correo && /Se canceló/.test(x.subject)));
  });
});

describe('Clases de un solo día', () => {
  const enDias = (n) => sumarDias(fechaLocal(), n);
  it('se dicta solo en su fecha, se reserva hasta 30 días antes y el panel la ve semana a semana', async () => {
    const fecha = enDias(20);
    const cl = await clase(10, { fecha, dia_semana: undefined, hora_inicio: '08:10', nombre: `Baile Fitness ${Date.now()}` });
    assert.equal(cl.fecha, fecha);
    assert.equal(cl.dia_semana, diaDe(fecha), 'el día de la semana sale de la fecha');

    const lista = (await admin.get('/api/clases')).datos.find(x => x.id === cl.id);
    assert.equal(lista.fecha, fecha);

    const s = await socia();
    const mias = (await s.web.get('/api/publico/mi-cuenta/clases')).datos.filter(x => x.clase_id === cl.id);
    assert.deepEqual(mias.map(x => x.fecha), [fecha], 'aparece una sola vez, en su fecha');
    assert.equal(mias[0].unica, true);
    assert.equal((await reservar(s, cl, sumarDias(fecha, 7))).status, 400, 'la semana siguiente no se dicta');
    assert.equal((await reservar(s, cl, fecha)).status, 200);

    assert.ok(!(await admin.get('/api/clases/sesiones')).datos.some(x => x.clase_id === cl.id), 'no está en esta semana');
    const semana = (await admin.get(`/api/clases/sesiones?desde=${enDias(14)}`)).datos;
    assert.ok(semana.some(x => x.clase_id === cl.id && x.fecha === fecha && x.reservadas === 1), 'el panel la ve al avanzar de semana');
  });

  it('no acepta fechas pasadas ni de más de un año', async () => {
    const base = { nombre: 'Evento', hora_inicio: '08:00', duracion_min: 60, cupos: 10 };
    assert.equal((await admin.post('/api/clases', { ...base, fecha: enDias(-1) })).status, 400);
    assert.equal((await admin.post('/api/clases', { ...base, fecha: enDias(400) })).status, 400);
    assert.equal((await admin.post('/api/clases', { ...base, fecha: 'mañana' })).status, 400);
  });

  it('reserva de una semanal a 3 semanas: ahora se puede (antes solo 7 días)', async () => {
    const cl = await clase(5);
    const s = await socia();
    assert.equal((await reservar(s, cl, sumarDias(manana, 21))).status, 200);
  });
});

describe('Clases: una socia no reserva dos clases que se cruzan', () => {
  it('a la misma hora (o que se pisan) no; justo después sí; cancelando la primera, puede tomar la otra', async () => {
    const a = await clase(5, { hora_inicio: '18:00', duracion_min: 60 });
    const cruzada = await clase(5, { hora_inicio: '18:30', duracion_min: 60 });
    const misma = await clase(5, { hora_inicio: '18:00', duracion_min: 45 });
    const despues = await clase(5, { hora_inicio: '19:00', duracion_min: 60 });
    const s = await socia();
    const r = await reservar(s, a);
    assert.equal(r.status, 200);
    for (const otra of [cruzada, misma]) {
      const no = await reservar(s, otra);
      assert.equal(no.status, 409);
      assert.match(no.datos.error, /se cruza con esta clase/);
    }
    assert.equal((await reservar(s, despues)).status, 200, 'la que empieza justo cuando termina sí');
    assert.equal((await s.web.post(`/api/publico/mi-cuenta/reservas/${r.datos.id}/cancelar`, {})).status, 200);
    assert.equal((await reservar(s, misma)).status, 200, 'cancelada la primera, ya puede (18:00 a 18:45 no pisa la de las 19:00)');
    // Otra socia no se ve afectada
    assert.equal((await reservar(await socia(), cruzada)).status, 200);
  });
});

describe('Clases: hora de fin y cruces de horario', () => {
  async function sede() {
    const [r] = await ctx.pool.query("INSERT INTO sedes (nombre, direccion, estado) VALUES (?, 'Av. de Prueba 123', 'Activo')", [`Sede cruce ${Date.now()}${Math.random()}`]);
    return r.insertId;
  }
  const base = (sede_id, extra = {}) => ({ nombre: `Clase ${Date.now()}`, dia_semana: 3, hora_inicio: '07:00', duracion_min: 78, cupos: 10, sede_id, ...extra });

  it('calcula la hora de fin con la duración', async () => {
    const s = await sede();
    const r = await admin.post('/api/clases', base(s));
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal((await admin.get('/api/clases')).datos.find(c => c.id === r.datos.id).hora_fin, '08:18');
  });

  it('avisa si se cruza con otra de la misma sede; se puede guardar igual confirmando', async () => {
    const s = await sede();
    await admin.post('/api/clases', base(s, { nombre: 'Baile mañana' }));
    const cruce = await admin.post('/api/clases', base(s, { nombre: 'Yoga', hora_inicio: '08:00', duracion_min: 60 }));
    assert.equal(cruce.status, 409);
    assert.match(cruce.datos.error, /Baile mañana/);
    assert.equal(cruce.datos.cruces.length, 1);
    assert.equal((await admin.post('/api/clases', base(s, { nombre: 'Yoga', hora_inicio: '08:00', duracion_min: 60, confirmar_cruce: true }))).status, 200);
  });

  it('no avisa si termina justo cuando empieza la otra, si es otra sede u otro día', async () => {
    const s = await sede(), otra = await sede();
    await admin.post('/api/clases', base(s, { duracion_min: 60 }));
    assert.equal((await admin.post('/api/clases', base(s, { hora_inicio: '08:00' }))).status, 200, 'una termina 8:00 y la otra empieza 8:00');
    assert.equal((await admin.post('/api/clases', base(otra))).status, 200, 'otra sede');
    assert.equal((await admin.post('/api/clases', base(s, { dia_semana: 4 }))).status, 200, 'otro día');
  });

  it('una clase de un solo día se cruza con la semanal de ese día de la semana', async () => {
    const s = await sede();
    const fecha = sumarDias(fechaLocal(), 10);
    await admin.post('/api/clases', base(s, { dia_semana: diaDe(fecha) }));
    const r = await admin.post('/api/clases', base(s, { fecha, nombre: 'Evento', hora_inicio: '07:30' }));
    assert.equal(r.status, 409);
  });
});

describe('Clases en curso', () => {
  it('quien reservó la sigue viendo mientras dura (en curso); las demás ya no pueden reservarla', async (t) => {
    const d = new Date();
    if (d.getHours() < 1 || d.getHours() >= 22) return t.skip('cerca de la medianoche');
    const hoy = fechaLocal();
    const inicio = new Date(d.getTime() - 10 * 60000);
    const hora = `${String(inicio.getHours()).padStart(2, '0')}:${String(inicio.getMinutes()).padStart(2, '0')}`;
    const cl = await clase(5, { dia_semana: diaDe(hoy), hora_inicio: hora, duracion_min: 60 });
    const s = await socia(), otra = await socia();
    await ctx.pool.query("INSERT INTO reservas_clases (clase_id, cliente_id, fecha, estado) VALUES (?, ?, ?, 'Reservada')", [cl.id, s.id, hoy]);

    const mia = (await s.web.get('/api/publico/mi-cuenta/clases')).datos.find(x => x.clase_id === cl.id && x.fecha === hoy);
    assert.ok(mia, 'la sigue viendo aunque ya empezó');
    assert.equal(mia.en_curso, true);
    assert.equal(mia.mi_reserva.estado, 'Reservada');
    assert.ok(!(await otra.web.get('/api/publico/mi-cuenta/clases')).datos.some(x => x.clase_id === cl.id && x.fecha === hoy), 'quien no reservó ya no la ve');
    assert.equal((await reservar(otra, cl, hoy)).status, 400, 'ya empezó');
  });
});

// Varias personas aprietan "Reservar" en el mismo instante: el cupo nunca se pasa del límite.
// La reserva bloquea la clase (SELECT ... FOR UPDATE) dentro de una transacción: la segunda espera a que termine la
// primera y ya ve el cupo ocupado, así que queda en lista de espera.
describe('Clases: reservas al mismo tiempo', () => {
  const contar = async (cl) => (await ctx.pool.query(
    "SELECT SUM(estado = 'Reservada') AS reservadas, SUM(estado = 'En espera') AS espera FROM reservas_clases WHERE clase_id = ? AND fecha = ?", [cl.id, manana]))[0][0];

  it('con 19 de 20 ocupados y dos a la vez: entra una sola, la otra queda en espera', async () => {
    const cl = await clase(20);
    for (let i = 0; i < 19; i++) assert.equal((await reservar(await socia(), cl)).datos.estado, 'Reservada');
    const [a, b] = [await socia(), await socia()];
    const r = await Promise.all([reservar(a, cl), reservar(b, cl)]);
    assert.deepEqual(r.map(x => x.status), [200, 200]);
    assert.deepEqual(r.map(x => x.datos.estado).sort(), ['En espera', 'Reservada']);
    const n = await contar(cl);
    assert.deepEqual([Number(n.reservadas), Number(n.espera)], [20, 1], 'nunca 21');
  });

  it('10 a la vez para 3 cupos: exactamente 3 reservadas y 7 en espera', async () => {
    const cl = await clase(3);
    const socias = [];
    for (let i = 0; i < 10; i++) socias.push(await socia());
    const r = await Promise.all(socias.map(s => reservar(s, cl)));
    assert.ok(r.every(x => x.status === 200), JSON.stringify(r.map(x => x.datos)));
    const n = await contar(cl);
    assert.deepEqual([Number(n.reservadas), Number(n.espera)], [3, 7]);
  });

  it('la misma socia aprieta dos veces a la vez: una sola reserva', async () => {
    const cl = await clase(5);
    const a = await socia();
    const r = await Promise.all([reservar(a, cl), reservar(a, cl)]);
    assert.deepEqual(r.map(x => x.status).sort(), [200, 400]);
    const [[{ n }]] = await ctx.pool.query('SELECT COUNT(*) AS n FROM reservas_clases WHERE clase_id = ? AND cliente_id = ?', [cl.id, a.id]);
    assert.equal(n, 1);
  });

  it('cancelar dos veces a la vez la misma reserva: sube una sola de la lista de espera', async () => {
    const cl = await clase(1);
    const a = await socia(), b = await socia(), c = await socia();
    const ra = await reservar(a, cl);
    await reservar(b, cl); await reservar(c, cl);
    await Promise.all([1, 2].map(() => a.web.post(`/api/publico/mi-cuenta/reservas/${ra.datos.id}/cancelar`, {})));
    const n = await contar(cl);
    assert.deepEqual([Number(n.reservadas), Number(n.espera)], [1, 1], 'el cupo liberado lo toma una sola');
  });
});
