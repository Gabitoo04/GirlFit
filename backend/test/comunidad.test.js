// Comunidad (ideas innovadoras): "Trae a tu amiga" (días gratis a las dos cuando la amiga se inscribe y paga; se
// quitan si se anula el pago) y rachas/retos (semanas seguidas con N visitas; cupón que recepción canjea una vez).
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');

let ctx, admin, plan;
const dniNuevo = () => String(76000000 + Math.floor(Math.random() * 3999999));
before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  [[plan]] = await ctx.pool.query("SELECT id, nombre, duracion_dias FROM membresias WHERE estado = 'Activo' ORDER BY id LIMIT 1");
  await admin.put('/api/comunidad/referidos/config', { activo: true, dias_invita: 7, dias_amiga: 5 });
});
after(() => ctx.cerrar());

const vence = async (id) => (await ctx.pool.query("SELECT DATE_FORMAT(fecha_vencimiento, '%Y-%m-%d') AS v FROM clientes_membresias WHERE id = ?", [id]))[0][0].v;
const sumar = (f, n) => require('../src/utils/constantes').sumarDias(f, n);
async function inscribir(dni, extra = {}) {
  return admin.post('/api/inscripcion', { acepta_terminos: true, documento: dni, nombre: 'Amiga Invitada Prueba', fecha_nacimiento: '1996-03-03', membresia_tipo: plan.nombre, metodo_pago: 'Efectivo', ...extra });
}

describe('Trae a tu amiga', () => {
  it('la amiga se inscribe con el código: las dos ganan sus días; al anular el pago se quitan', async () => {
    const socia = await ctx.crearClienta({ conMembresia: true });
    const [[m]] = await ctx.pool.query('SELECT id FROM clientes_membresias WHERE cliente_id = ?', [socia.id]);
    const venceAntes = await vence(m.id);
    const codigo = await require('../src/services/referidosService').codigoDe(socia.id);
    assert.match(codigo, /^[A-Z]{1,5}[A-Z2-9]{4}$/);
    // La web muestra de quién es (solo el primer nombre)
    const pub = await ctx.cliente().get(`/api/publico/amiga/${codigo.toLowerCase()}`);
    assert.equal(pub.status, 200);
    assert.deepEqual([pub.datos.nombre, pub.datos.dias_amiga], ['Clienta', 5]);
    assert.equal((await ctx.cliente().get('/api/publico/amiga/NOEXISTE9')).status, 404);

    // Código inválido o propio: no deja inscribir
    assert.equal((await inscribir(dniNuevo(), { codigo_amiga: 'XXXX9999' })).status, 400);
    assert.match((await inscribir(socia.dni, { codigo_amiga: codigo })).datos.error, /propio código|primera vez|ya pertenece/);

    const dni = dniNuevo();
    const r = await inscribir(dni, { codigo_amiga: codigo });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const [[amiga]] = await ctx.pool.query('SELECT c.id, m.id AS membresia, p.id AS pago FROM clientes c JOIN clientes_membresias m ON m.cliente_id = c.id JOIN pagos p ON p.membresia_id = m.id WHERE c.documento = ?', [dni]);
    assert.equal(await vence(m.id), sumar(venceAntes, 7), 'la que invitó: +7');
    const venceAmiga = await vence(amiga.membresia);
    assert.equal(venceAmiga, sumar(require('../src/utils/constantes').fechaLocal(), plan.duracion_dias + 5), 'la amiga: +5');

    // La socia lo ve en su app
    const ref = await require('../src/services/referidosService').deClienta(socia.id, 'http://x');
    assert.equal(ref.amigas.length, 1);
    assert.deepEqual([ref.dias_ganados, ref.enlace], [7, `http://x/paginaweb/pages/membresias.html?amiga=${codigo}`]);
    // El panel lo lista
    const lista = (await admin.get('/api/comunidad/referidos')).datos;
    assert.ok(lista.filas.some(f => f.amiga_id === amiga.id && f.estado === 'Otorgado'));

    // Se anula el pago de la amiga: se quitan los días
    const an = await admin.post(`/api/pagos/${amiga.pago}/anular`, { pin: require('./helpers/pin')(), motivo: 'Prueba de referidos' });
    assert.equal(an.status, 200, JSON.stringify(an.datos));
    assert.equal(await vence(m.id), venceAntes, 'la que invitó vuelve a su fecha');
    const [[fila]] = await ctx.pool.query('SELECT estado FROM referidos WHERE referida_id = ?', [amiga.id]);
    assert.equal(fila.estado, 'Anulado');
  });

  it('si la que invita no tiene membresía vigente, los días quedan a favor y se suman en su renovación', async () => {
    const socia = await ctx.crearClienta({ conMembresia: true, dias: -3 }); // venció hace 3 días
    const codigo = await require('../src/services/referidosService').codigoDe(socia.id);
    assert.equal((await inscribir(dniNuevo(), { codigo_amiga: codigo })).status, 200);
    const [[c]] = await ctx.pool.query('SELECT dias_regalo FROM clientes WHERE id = ?', [socia.id]);
    assert.equal(c.dias_regalo, 7);
    const ren = await admin.post('/api/membresias/renovar', { cliente_id: socia.id, plan_id: plan.id, metodo_pago: 'Efectivo' });
    assert.ok([200, 201].includes(ren.status), JSON.stringify(ren.datos));
    const [[m]] = await ctx.pool.query("SELECT DATE_FORMAT(fecha_inicio, '%Y-%m-%d') AS i, DATE_FORMAT(fecha_vencimiento, '%Y-%m-%d') AS v, observaciones FROM clientes_membresias WHERE cliente_id = ? ORDER BY id DESC LIMIT 1", [socia.id]);
    assert.equal(m.v, sumar(m.i, plan.duracion_dias + 7));
    assert.match(m.observaciones, /\+7 días a favor/);
    const [[d]] = await ctx.pool.query('SELECT dias_regalo FROM clientes WHERE id = ?', [socia.id]);
    assert.equal(d.dias_regalo, 0, 'se usaron');
  });
});

describe('Rachas y retos', () => {
  it('la racha cuenta semanas con N visitas; un reto cumplido da un cupón que se canjea una sola vez', async () => {
    const retos = require('../src/services/retosService');
    const c = await ctx.crearClienta({ conMembresia: true });
    const hoy = require('../src/utils/constantes').fechaLocal();
    const lunes = retos.lunesDe(hoy);
    // 3 visitas en cada una de las 3 semanas anteriores (lunes, miércoles y viernes) y 1 esta semana
    for (let s = 1; s <= 3; s++) {
      for (const d of [0, 2, 4]) await ctx.pool.query("INSERT INTO asistencias (cliente_id, estado, fecha_hora) VALUES (?, 'Ingreso Exitoso', ?)", [c.id, `${sumar(lunes, -7 * s + d)} 10:00:00`]);
    }
    await ctx.pool.query("INSERT INTO asistencias (cliente_id, estado, fecha_hora) VALUES (?, 'Ingreso Exitoso', ?)", [c.id, `${lunes} 09:00:00`]);
    let racha = await retos.rachaDe(c.id);
    assert.deepEqual([racha.semanas, racha.esta_semana, racha.meta_semana], [3, 1, 3], 'la semana en curso no corta la racha');

    // Reto activo "racha de 3 semanas"
    const r = await admin.post('/api/comunidad/retos', { nombre: 'Racha de 3 semanas prueba', tipo: 'racha_semanas', meta: 3, premio: 'Botella GIRL FIT', dias_canje: 15 });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const app = await retos.deClienta(c.id);
    const cupon = app.cupones.find(x => x.premio === 'Botella GIRL FIT');
    assert.ok(cupon && /^GF[A-Z2-9]{6}$/.test(cupon.codigo), 'ganó su cupón');
    assert.equal((await retos.deClienta(c.id)).cupones.filter(x => x.premio === 'Botella GIRL FIT').length, 1, 'no se repite en la misma racha');

    // Recepción lo canjea una vez
    const ok = await admin.post('/api/comunidad/premios/canjear', { codigo: cupon.codigo.toLowerCase() });
    assert.equal(ok.status, 200, JSON.stringify(ok.datos));
    assert.equal(ok.datos.premio, 'Botella GIRL FIT');
    const otra = await admin.post('/api/comunidad/premios/canjear', { codigo: cupon.codigo });
    assert.equal(otra.status, 409);
    assert.match(otra.datos.error, /ya se canjeó/);
    assert.equal((await admin.post('/api/comunidad/premios/canjear', { codigo: 'GFZZZZZZ' })).status, 404);

    // Con 4 visitas por semana como meta, la racha cae a 0
    await admin.put('/api/comunidad/retos/config', { visitas_semana: 4 });
    racha = await retos.rachaDe(c.id);
    assert.equal(racha.semanas, 0);
    await admin.put('/api/comunidad/retos/config', { visitas_semana: 3 });
    // Pausar y eliminar (borrado lógico)
    assert.equal((await admin.patch(`/api/comunidad/retos/${r.datos.id}/estado`, { estado: 'Inactivo' })).status, 200);
    assert.equal((await admin.del(`/api/comunidad/retos/${r.datos.id}`)).status, 200);
    const [[fila]] = await ctx.pool.query('SELECT estado FROM retos WHERE id = ?', [r.datos.id]);
    assert.equal(fila.estado, 'Eliminado');
    // Sin sesión no
    assert.equal((await ctx.cliente().get('/api/comunidad/retos')).status, 401);
  });
});
