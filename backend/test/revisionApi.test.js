// Huecos encontrados en la revisión de la API (noviembre): cada prueba reproduce el caso que fallaba.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');
const { fechaLocal, sumarDias } = require('../src/utils/constantes');

let ctx, admin;
before(async () => { ctx = await iniciar(); admin = await ctx.cliente().login('admin'); });
after(() => ctx.cerrar());

const hoy = fechaLocal();
const membresiaDe = async (clienteId) => (await ctx.pool.query(
  "SELECT id FROM clientes_membresias WHERE cliente_id = ? ORDER BY id DESC LIMIT 1", [clienteId]))[0][0].id;

describe('Membresías: edición manual', () => {
  it('una membresía cancelada no se reactiva a mano (sería entrar sin pagar)', async () => {
    const c = await ctx.crearClienta({ conMembresia: true });
    const id = await membresiaDe(c.id);
    await ctx.pool.query("UPDATE clientes_membresias SET estado = 'Cancelada' WHERE id = ?", [id]);
    const r = await admin.put(`/api/membresias/${id}`, { estado: 'Activa' });
    assert.equal(r.status, 400, JSON.stringify(r.datos));
    assert.match(r.datos.error, /cancelada no se puede reactivar/);
  });

  it('al editar las fechas no se cruza con otra activa de la misma clienta', async () => {
    const c = await ctx.crearClienta({ conMembresia: true, dias: 30 });
    const primera = await membresiaDe(c.id);
    await ctx.pool.query(
      "INSERT INTO clientes_membresias (cliente_id, tipo, precio, fecha_inicio, fecha_vencimiento, estado) VALUES (?, 'Membresía mensual', 100, CURDATE() + INTERVAL 40 DAY, CURDATE() + INTERVAL 70 DAY, 'Activa')", [c.id]);
    const r = await admin.put(`/api/membresias/${primera}`, { fecha_vencimiento: sumarDias(hoy, 50) });
    assert.equal(r.status, 400, JSON.stringify(r.datos));
    assert.match(r.datos.error, /vigente en esas fechas/);
    assert.equal((await admin.put(`/api/membresias/${primera}`, { observaciones: 'Solo una nota' })).status, 200, 'editar otra cosa sí se puede');
  });

  it('no se crea a mano para una clienta dada de baja', async () => {
    const c = await ctx.crearClienta();
    await ctx.pool.query("UPDATE clientes SET estado = 'Eliminado' WHERE id = ?", [c.id]);
    const [[plan]] = await ctx.pool.query("SELECT nombre FROM membresias WHERE estado = 'Activo' LIMIT 1");
    const r = await admin.post('/api/membresias', { cliente_id: c.id, tipo: plan.nombre, fecha_inicio: hoy, fecha_vencimiento: sumarDias(hoy, 30) });
    assert.equal(r.status, 400, JSON.stringify(r.datos));
  });
});

describe('Pagos: cobrar un pago pendiente', () => {
  it('al pasar a Pagado entra a la caja de hoy y guarda quién cobró', async () => {
    const c = await ctx.crearClienta();
    const [r] = await ctx.pool.query(
      "INSERT INTO pagos (cliente_id, concepto, monto, metodo_pago, canal, estado, fecha_pago) VALUES (?, 'Matrícula', 50, 'Efectivo', 'Presencial', 'Pendiente', NOW() - INTERVAL 2 DAY)", [c.id]);
    const res = await admin.put(`/api/pagos/${r.insertId}`, { estado: 'Pagado' });
    assert.equal(res.status, 200, JSON.stringify(res.datos));
    const [[p]] = await ctx.pool.query("SELECT DATE_FORMAT(fecha_pago, '%Y-%m-%d') AS dia, registrado_por FROM pagos WHERE id = ?", [r.insertId]);
    assert.equal(p.dia, hoy);
    assert.ok(p.registrado_por, 'queda quién cobró');
  });
});

describe('Peticiones al mismo tiempo', () => {
  it('dos salidas de caja a la vez no sacan el mismo efectivo', async (t) => {
    // Otra prueba pudo cerrar la caja de hoy: se aparta ese cierre mientras dura esta y luego se devuelve
    const [[cierre]] = await ctx.pool.query('SELECT id FROM cierres_caja WHERE fecha = ?', [hoy]);
    if (cierre) {
      await ctx.pool.query("UPDATE cierres_caja SET fecha = '2000-01-01' WHERE id = ?", [cierre.id]);
      t.after(() => ctx.pool.query('UPDATE cierres_caja SET fecha = ? WHERE id = ?', [hoy, cierre.id]));
    }
    const { esperadoEfectivo } = (await admin.get(`/api/caja?fecha=${hoy}`)).datos.actual;
    const c = await ctx.crearClienta();
    await ctx.pool.query("INSERT INTO pagos (cliente_id, concepto, monto, metodo_pago, canal, estado) VALUES (?, 'Prueba', 100, 'Efectivo', 'Presencial', 'Pagado')", [c.id]);
    const monto = Math.round((esperadoEfectivo + 100) * 100) / 100; // todo el efectivo de la caja
    const otro = await ctx.cliente().login('admin');
    const [a, b] = await Promise.all([
      admin.post('/api/caja/egresos', { monto, categoria: 'Compra', motivo: 'Compra de insumos' }),
      otro.post('/api/caja/egresos', { monto, categoria: 'Compra', motivo: 'Compra de insumos' })
    ]);
    assert.deepEqual([a.status, b.status].sort(), [201, 400], JSON.stringify([a.datos, b.datos]));
    const ok = a.status === 201 ? a : b;
    await admin.post(`/api/caja/egresos/${ok.datos.id}/anular`, { pin: require('./helpers/pin')(), motivo: 'Limpieza de la prueba' });
  });

  it('dos registros de asistencia a la vez dejan un solo ingreso', async () => {
    const c = await ctx.crearClienta({ conMembresia: true });
    const otro = await ctx.cliente().login('admin');
    await Promise.all([
      admin.post('/api/asistencias/registrar', { cliente_id: c.id, metodo: 'Manual' }),
      otro.post('/api/asistencias/registrar', { cliente_id: c.id, metodo: 'Manual' })
    ]);
    const [[{ n }]] = await ctx.pool.query("SELECT COUNT(*) AS n FROM asistencias WHERE cliente_id = ? AND estado = 'Ingreso Exitoso'", [c.id]);
    assert.equal(n, 1);
  });
});

describe('Baja de una clienta y clases', () => {
  async function claseLlena(cupos) {
    const manana = sumarDias(hoy, 1);
    const [r] = await ctx.pool.query(
      "INSERT INTO clases (nombre, dia_semana, fecha, hora_inicio, duracion_min, cupos, estado) VALUES ('Prueba revisión', WEEKDAY(?) + 1, ?, '10:00:00', 60, ?, 'Activa')", [manana, manana, cupos]);
    return { id: r.insertId, fecha: manana };
  }
  const reservar = (claseId, fecha, clienteId, estado) => ctx.pool.query(
    'INSERT INTO reservas_clases (clase_id, cliente_id, fecha, estado) VALUES (?, ?, ?, ?)', [claseId, clienteId, fecha, estado]);
  const estadoDe = async (claseId, clienteId) => (await ctx.pool.query(
    'SELECT estado FROM reservas_clases WHERE clase_id = ? AND cliente_id = ?', [claseId, clienteId]))[0][0].estado;

  it('al dar de baja a una clienta su reserva se cancela y sube la siguiente de la lista de espera', async () => {
    const clase = await claseLlena(1);
    const ana = await ctx.crearClienta({ conMembresia: true });
    const bea = await ctx.crearClienta({ conMembresia: true });
    await reservar(clase.id, clase.fecha, ana.id, 'Reservada');
    await reservar(clase.id, clase.fecha, bea.id, 'En espera');
    const r = await admin.del(`/api/clientes/${ana.id}`);
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal(await estadoDe(clase.id, ana.id), 'Cancelada');
    assert.equal(await estadoDe(clase.id, bea.id), 'Reservada');
  });

  it('en la lista de espera se salta a quien ya no tiene membresía', async () => {
    const clase = await claseLlena(1);
    const ana = await ctx.crearClienta({ conMembresia: true });
    const sinMembresia = await ctx.crearClienta();
    const bea = await ctx.crearClienta({ conMembresia: true });
    await reservar(clase.id, clase.fecha, ana.id, 'Reservada');
    await reservar(clase.id, clase.fecha, sinMembresia.id, 'En espera');
    await new Promise(r => setTimeout(r, 1100)); // creado_en distinto: Bea va después en la lista
    await reservar(clase.id, clase.fecha, bea.id, 'En espera');
    await admin.del(`/api/clientes/${ana.id}`);
    assert.equal(await estadoDe(clase.id, sinMembresia.id), 'En espera');
    assert.equal(await estadoDe(clase.id, bea.id), 'Reservada');
  });

  it('al subir los cupos de una clase sube la lista de espera; al cambiarle la hora se cancelan sus reservas', async () => {
    const clase = await claseLlena(1);
    const ana = await ctx.crearClienta({ conMembresia: true });
    const bea = await ctx.crearClienta({ conMembresia: true });
    await reservar(clase.id, clase.fecha, ana.id, 'Reservada');
    await reservar(clase.id, clase.fecha, bea.id, 'En espera');
    const base = { nombre: 'Prueba revisión', fecha: clase.fecha, hora_inicio: '10:00', duracion_min: 60, confirmar_cruce: true };
    const r = await admin.put(`/api/clases/${clase.id}`, { ...base, cupos: 2 });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal(await estadoDe(clase.id, bea.id), 'Reservada');
    await admin.put(`/api/clases/${clase.id}`, { ...base, cupos: 2, hora_inicio: '18:00' });
    assert.equal(await estadoDe(clase.id, ana.id), 'Cancelada');
    assert.equal(await estadoDe(clase.id, bea.id), 'Cancelada');
  });
});

describe('Ventas y progreso', () => {
  it('no se vende en mostrador a una clienta dada de baja', async () => {
    const c = await ctx.crearClienta();
    await ctx.pool.query("UPDATE clientes SET estado = 'Eliminado' WHERE id = ?", [c.id]);
    const [[p]] = await ctx.pool.query("SELECT id FROM productos WHERE stock > 0 LIMIT 1");
    const r = await admin.post('/api/ventas', { cliente_id: c.id, carrito: [{ id: p.id, cantidad: 1 }], metodo_pago: 'Efectivo' });
    assert.equal(r.status, 400, JSON.stringify(r.datos));
  });

  it('deshacer el entrenamiento de hoy no lo borra: deja de contar y se puede volver a marcar', async () => {
    const progreso = require('../src/services/progresoService');
    const c = await ctx.crearClienta();
    await progreso.marcar(c.id, { minutos: 45 });
    const r = await progreso.deshacer(c.id);
    const [[fila]] = await ctx.pool.query('SELECT minutos FROM entrenamientos WHERE cliente_id = ?', [c.id]);
    assert.equal(fila.minutos, 0, 'la fila sigue en la base');
    assert.equal(JSON.stringify(r).includes('"minutos":45'), false);
    await progreso.marcar(c.id, { minutos: 30 });
    const [[otra]] = await ctx.pool.query('SELECT minutos FROM entrenamientos WHERE cliente_id = ?', [c.id]);
    assert.equal(otra.minutos, 30);
  });
});

describe('Turnos del personal agregados por el administrador', () => {
  it('no acepta una hora que todavía no llega ni turnos que se cruzan', async () => {
    const [[u]] = await ctx.pool.query("SELECT id FROM usuarios WHERE correo = 'recepcion@girlfit.test'");
    const ayer = sumarDias(hoy, -1);
    const crear = (d) => admin.post('/api/personal/asistencias', { usuario_id: u.id, ...d });
    const primero = await crear({ fecha: ayer, entrada: '08:00', salida: '12:00' });
    assert.equal(primero.status, 200, JSON.stringify(primero.datos));
    const cruce = await crear({ fecha: ayer, entrada: '11:00', salida: '14:00' });
    assert.equal(cruce.status, 400, JSON.stringify(cruce.datos));
    assert.match(cruce.datos.error, /Se cruza/);
    assert.equal((await crear({ fecha: ayer, entrada: '12:00', salida: '15:00' })).status, 200, 'uno justo después sí');
    if (new Date().getHours() < 23) {
      assert.equal((await crear({ fecha: hoy, entrada: '23:59' })).status, 400, 'hora futura');
    }
  });
});
