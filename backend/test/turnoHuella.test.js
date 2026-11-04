// Turno del personal con huella (pedido del cliente; lo manual de Mi perfil queda de respaldo).
// - En recepción pone el dedo: inicia o termina su turno. Con el turno abierto no se entrena (supervisa).
// - Con contrato en planta 100% entrena gratis (queda como "Entrenamiento", no suma horas); sin contrato en planta,
//   si es socia (mismo DNI), entra como clienta con su membresía.
// - La misma persona registra su huella UNA vez (como clienta o como personal) y le sirve para las dos cosas.
// - La cámara no la cuenta como clienta mientras está en su turno.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { iniciar } = require('./helpers/entorno');
const { registrarHuella } = require('./helpers/lectorHuella');

let ctx, admin;
const dniNuevo = () => String(76000000 + Math.floor(Math.random() * 999999));

async function crearTrabajadora({ planta = false, dni = dniNuevo() } = {}) {
  const r = await admin.post('/api/usuarios', {
    nombre: 'Entrenadora Huella Paz', correo: `turno.${crypto.randomBytes(4).toString('hex')}@gmail.com`,
    password: 'ClaveTurno2026', perfil: 'Entrenadora', dni, contrato_planta: planta
  });
  assert.equal(r.status, 201, JSON.stringify(r.datos));
  return { id: r.datos.data.id, dni };
}

// Pone el dedo en el lector de recepción
async function ponerDedo(lector) {
  const o = await admin.post('/api/webauthn/clientes/login-options');
  return admin.post('/api/webauthn/clientes/login-verify', lector.firmar(o.datos, ctx.base));
}
const accion = (a) => admin.post('/api/webauthn/clientes/personal', { accion: a });
const registros = async (usuarioId) => (await ctx.pool.query(
  'SELECT tipo, metodo, salida IS NULL AS abierto FROM asistencias_personal WHERE usuario_id = ? AND eliminado_en IS NULL ORDER BY id', [usuarioId]))[0];

before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
});
after(() => ctx.cerrar());

describe('Turno del personal con huella', () => {
  it('registrar la huella pide la autorización de la trabajadora y su DNI', async () => {
    const t = await crearTrabajadora();
    assert.equal((await admin.post(`/api/usuarios/${t.id}/huella/opciones`, {})).status, 400, 'sin autorización');
    await ctx.pool.query('UPDATE usuarios SET dni = NULL WHERE id = ?', [t.id]);
    const sinDni = await admin.post(`/api/usuarios/${t.id}/huella/opciones`, { autoriza: true });
    assert.equal(sinDni.status, 400);
    assert.match(sinDni.datos.error, /DNI/);
    await ctx.pool.query('UPDATE usuarios SET dni = ? WHERE id = ?', [t.dni, t.id]);
    const { respuesta } = await registrarHuella(admin, ctx.base, `/api/usuarios/${t.id}/huella`, { autoriza: true });
    assert.equal(respuesta.status, 200, JSON.stringify(respuesta.datos));
    const [[u]] = await ctx.pool.query('SELECT huella_autorizada_en IS NOT NULL AS ok FROM usuarios WHERE id = ?', [t.id]);
    assert.equal(u.ok, 1, 'queda la fecha de la autorización');
    const lista = (await admin.get('/api/usuarios')).datos;
    assert.equal(lista.find(x => x.id === t.id).huellas, 1, 'Usuarios muestra que tiene huella');
  });

  it('contrato en planta: inicia y termina su turno; durante el turno no entrena; después entrena gratis', async () => {
    const t = await crearTrabajadora({ planta: true });
    const { lector } = await registrarHuella(admin, ctx.base, `/api/usuarios/${t.id}/huella`, { autoriza: true });

    let v = await ponerDedo(lector);
    assert.equal(v.status, 200, JSON.stringify(v.datos));
    assert.deepEqual([v.datos.opciones, v.datos.personal.en_turno, v.datos.personal.planta], [['trabajar', 'entrenar'], false, true]);
    const ini = await accion('trabajar');
    assert.equal(ini.status, 200, JSON.stringify(ini.datos));
    assert.match(ini.datos.mensaje, /turno iniciado/);
    assert.equal((await accion('terminar')).status, 400, 'cada acción necesita volver a poner el dedo');

    v = await ponerDedo(lector);
    assert.deepEqual(v.datos.opciones, ['terminar'], 'en turno solo puede terminarlo');
    const enTurno = await accion('entrenar');
    assert.equal(enTurno.status, 409);
    assert.match(enTurno.datos.error, /durante el turno no se entrena/);

    await ponerDedo(lector);
    assert.equal((await accion('terminar')).status, 200);
    await ponerDedo(lector);
    const ent = await accion('entrenar');
    assert.equal(ent.status, 200, JSON.stringify(ent.datos));
    assert.match(ent.datos.mensaje, /entrenamiento registrado/);

    assert.deepEqual((await registros(t.id)).map(r => [r.tipo, r.metodo, r.abierto]), [['Turno', 'Huella', 0], ['Entrenamiento', 'Huella', 0]]);
    const hoy = (await admin.get('/api/personal/asistencias')).datos;
    const suyo = hoy.resumen.find(r => r.usuario_id === t.id);
    assert.equal(suyo.dias, 1, 'el entrenamiento no cuenta como día trabajado');
    assert.ok(hoy.filas.some(f => f.usuario_id === t.id && f.tipo === 'Entrenamiento'), 'pero se ve en la lista');
  });

  it('sin contrato en planta: si es socia entra como clienta con su membresía; si no, no puede entrenar', async () => {
    const socia = await ctx.crearClienta({ conMembresia: true });
    const t = await crearTrabajadora({ dni: socia.dni });
    const { lector } = await registrarHuella(admin, ctx.base, `/api/usuarios/${t.id}/huella`, { autoriza: true });
    let v = await ponerDedo(lector);
    assert.deepEqual([v.datos.opciones, v.datos.personal.socia], [['trabajar', 'entrenar'], true]);
    const r = await accion('entrenar');
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const [[a]] = await ctx.pool.query("SELECT estado FROM asistencias WHERE cliente_id = ? AND DATE(fecha_hora) = CURDATE()", [socia.id]);
    assert.equal(a.estado, 'Ingreso Exitoso');
    assert.deepEqual(await registros(t.id), [], 'no queda como turno ni como entrenamiento del personal');

    const sola = await crearTrabajadora();
    const otra = await registrarHuella(admin, ctx.base, `/api/usuarios/${sola.id}/huella`, { autoriza: true });
    v = await ponerDedo(otra.lector);
    assert.deepEqual(v.datos.opciones, ['trabajar'], 'sin planta y sin membresía: solo trabajar');
    assert.equal((await accion('entrenar')).status, 403);
  });

  it('una sola huella por persona: si ya la tiene como clienta, le sirve para su turno', async () => {
    const socia = await ctx.crearClienta({ conMembresia: true });
    await admin.post(`/api/clientes/${socia.id}/consentimiento`, { acepta: true, fecha_nacimiento: '1990-03-03' });
    const comoClienta = await registrarHuella(admin, ctx.base, `/api/clientes/${socia.id}/huellas`);
    assert.equal(comoClienta.respuesta.status, 200, JSON.stringify(comoClienta.respuesta.datos));
    const t = await crearTrabajadora({ dni: socia.dni, planta: true });
    await ctx.pool.query('UPDATE usuarios SET huella_autorizada_en = NOW() WHERE id = ?', [t.id]);

    const otra = await admin.post(`/api/usuarios/${t.id}/huella/opciones`, { autoriza: true });
    assert.equal(otra.status, 409, 'no se registra una segunda huella');
    assert.match(otra.datos.error, /como clienta/);

    const v = await ponerDedo(comoClienta.lector);
    assert.deepEqual(v.datos.opciones, ['trabajar', 'entrenar'], 'su huella de clienta la reconoce como personal');
    assert.equal((await accion('trabajar')).status, 200);
    // Y al revés: con huella de personal no se le registra otra como clienta
    const otraSocia = await ctx.crearClienta();
    const t2 = await crearTrabajadora({ dni: otraSocia.dni });
    await registrarHuella(admin, ctx.base, `/api/usuarios/${t2.id}/huella`, { autoriza: true });
    await admin.post(`/api/clientes/${otraSocia.id}/consentimiento`, { acepta: true, fecha_nacimiento: '1990-03-03' });
    const dup = await admin.post(`/api/clientes/${otraSocia.id}/huellas/opciones`);
    assert.equal(dup.status, 409);
  });

  it('la cámara no la cuenta como clienta mientras está en su turno', async () => {
    const socia = await ctx.crearClienta({ conMembresia: true });
    const t = await crearTrabajadora({ dni: socia.dni });
    const asistencia = require('../src/services/asistenciaService');
    await require('../src/services/asistenciaPersonalService').marcar(t.id, 'Manual');
    const r = await asistencia.registrarIngreso(socia.id, 'Facial');
    assert.equal(r.estado, 'Personal');
    const [[{ n }]] = await ctx.pool.query('SELECT COUNT(*) AS n FROM asistencias WHERE cliente_id = ?', [socia.id]);
    assert.equal(n, 0);
  });

  it('quitar la huella o eliminar a la trabajadora borra su huella', async () => {
    const t = await crearTrabajadora();
    const { lector } = await registrarHuella(admin, ctx.base, `/api/usuarios/${t.id}/huella`, { autoriza: true });
    const q = await admin.del(`/api/usuarios/${t.id}/huella`);
    assert.equal(q.datos.huellas, 1);
    assert.equal((await ponerDedo(lector)).status, 404, 'ya no la reconoce');

    const t2 = await crearTrabajadora();
    await registrarHuella(admin, ctx.base, `/api/usuarios/${t2.id}/huella`, { autoriza: true });
    assert.equal((await admin.del(`/api/usuarios/${t2.id}`)).status, 200);
    const [[{ n }]] = await ctx.pool.query('SELECT COUNT(*) AS n FROM credenciales_huella_personal WHERE usuario_id = ?', [t2.id]);
    assert.equal(n, 0);
  });
});
