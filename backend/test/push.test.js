// Notificaciones push de la app: registro del celular y avisos (clase nueva, clase cancelada, rutina nueva, pedido).
// No salen de verdad (PUSH_SIMULADO=1): quedan en pushService.enviados.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');
const { fechaLocal, sumarDias } = require('../src/utils/constantes');

let ctx, admin, push;
before(async () => { ctx = await iniciar(); admin = await ctx.cliente().login('admin'); push = require('../src/services/pushService'); });
after(() => ctx.cerrar());

const esperar = (ms) => new Promise(r => setTimeout(r, ms));
const token = () => `ExponentPushToken[prueba${Date.now()}${Math.floor(Math.random() * 1e6)}]`;
const avisosA = (t) => push.enviados.filter(m => m.to === t);

async function sociaConCelular({ conMembresia = true } = {}) {
  const c = await ctx.crearClienta({ conMembresia });
  const web = ctx.cliente();
  assert.equal((await ctx.entrarMiCuenta(web, c.dni)).status, 200);
  const t = token();
  const r = await web.post('/api/publico/mi-cuenta/push', { token: t, plataforma: 'android' });
  assert.equal(r.status, 200, JSON.stringify(r.datos));
  assert.equal(r.datos.ok, true);
  return { ...c, web, token: t };
}

describe('Notificaciones push de la app', () => {
  it('registrar pide sesión y un token de Expo válido; quitar lo borra', async () => {
    const sinSesion = await ctx.cliente().post('/api/publico/mi-cuenta/push', { token: token() });
    assert.equal(sinSesion.status, 401);
    const s = await sociaConCelular();
    const raro = await s.web.post('/api/publico/mi-cuenta/push', { token: 'no-es-un-token' });
    assert.equal(raro.datos.ok, false, 'un texto cualquiera no se guarda');
    const [[{ n }]] = await ctx.pool.query('SELECT COUNT(*) n FROM push_dispositivos WHERE token = ?', [s.token]);
    assert.equal(Number(n), 1);
    // Registrar dos veces el mismo celular no lo duplica
    await s.web.post('/api/publico/mi-cuenta/push', { token: s.token });
    const [[{ m }]] = await ctx.pool.query('SELECT COUNT(*) m FROM push_dispositivos WHERE token = ?', [s.token]);
    assert.equal(Number(m), 1);
    await s.web.post('/api/publico/mi-cuenta/push/quitar', { token: s.token });
    const [[{ k }]] = await ctx.pool.query('SELECT COUNT(*) k FROM push_dispositivos WHERE token = ?', [s.token]);
    assert.equal(Number(k), 0, 'al apagar los avisos el celular se borra');
  });

  it('clase nueva: avisa a las socias con membresía vigente, no a las que no tienen', async () => {
    const con = await sociaConCelular({ conMembresia: true });
    const sin = await sociaConCelular({ conMembresia: false });
    const r = await admin.post('/api/clases', { nombre: `Zumba ${Date.now()}`, fecha: sumarDias(fechaLocal(), 2), hora_inicio: '09:00', duracion_min: 60, cupos: 10, confirmar_cruce: true });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    await esperar(300);
    const a = avisosA(con.token);
    assert.equal(a.length, 1);
    assert.match(a[0].title, /Nueva clase: Zumba/);
    assert.match(a[0].body, /a las 09:00 · Resérvala en la app/);
    assert.equal(a[0].data.pestana, 'clases');
    assert.equal(avisosA(sin.token).length, 0, 'sin membresía vigente no le llega');
  });

  it('clase eliminada: avisa a quien la tenía reservada', async () => {
    const s = await sociaConCelular();
    const manana = sumarDias(fechaLocal(), 1);
    const c = await admin.post('/api/clases', { nombre: `Yoga ${Date.now()}`, fecha: manana, hora_inicio: '20:00', duracion_min: 60, cupos: 5, confirmar_cruce: true });
    assert.equal(c.status, 200, JSON.stringify(c.datos));
    const res = await s.web.post('/api/publico/mi-cuenta/reservas', { clase_id: c.datos.id, fecha: manana });
    assert.equal(res.status, 200, JSON.stringify(res.datos));
    const antes = avisosA(s.token).length;
    assert.equal((await admin.del(`/api/clases/${c.datos.id}`)).status, 200);
    await esperar(200);
    const nuevos = avisosA(s.token).slice(antes);
    assert.equal(nuevos.length, 1);
    assert.match(nuevos[0].title, /Se canceló la clase Yoga/);
    assert.doesNotMatch(nuevos[0].body, /</, 'el texto va sin etiquetas HTML');
  });

  it('rutina nueva: le avisa a la clienta', async () => {
    const s = await sociaConCelular();
    const ejercicios = JSON.stringify([{ diaSemana: 1, musculos: [{ nombre: 'Glúteos', ejercicios: ['Sentadilla con barra'] }] }]);
    const [rut] = await ctx.pool.query("INSERT INTO rutinas (nombre, dias_semana, grupos_musculares, ejercicios, estado) VALUES ('Rutina Push', 'Lunes', 'Piernas', ?, 'Activa')", [ejercicios]);
    const r = await admin.post('/api/rutinas/asignaciones', { cliente_id: s.id, rutina_id: rut.insertId });
    assert.ok([200, 201].includes(r.status), JSON.stringify(r.datos));
    await esperar(200);
    const a = avisosA(s.token);
    assert.equal(a.length, 1);
    assert.match(a[0].title, /rutina nueva/);
    assert.equal(a[0].data.pestana, 'rutina');
  });

  it('una clienta dada de baja ya no recibe avisos', async () => {
    const s = await sociaConCelular();
    await ctx.pool.query("UPDATE clientes SET estado = 'Inactivo' WHERE id = ?", [s.id]);
    const n = await push.aClientes([s.id], { titulo: 'x', cuerpo: 'y' });
    assert.equal(n, 0);
  });
});
