// Consentimiento para datos biométricos (Ley 29733) y protección de menores.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { iniciar } = require('./helpers/entorno');
const { registrarHuella } = require('./helpers/lectorHuella');

let ctx, admin, recepcion, plan;
const fechaHaceAnios = (anios) => {
  const d = new Date(); d.setFullYear(d.getFullYear() - anios); d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const dniNuevo = () => String(74000000 + Math.floor(Math.random() * 999999));
const consentimientos = async (id) => (await ctx.pool.query('SELECT * FROM consentimientos_biometricos WHERE cliente_id = ? ORDER BY id', [id]))[0];

before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  recepcion = await ctx.cliente().login('recepcion');
  [[plan]] = await ctx.pool.query("SELECT nombre FROM membresias WHERE estado = 'Activo' LIMIT 1");
});
after(() => ctx.cerrar());

describe('Inscripción con biometría', () => {
  const base = () => ({ acepta_terminos: true, fecha_nacimiento: '1995-05-05', documento: dniNuevo(), nombre: 'Clienta Consentimiento', membresia_tipo: plan.nombre, metodo_pago: 'Efectivo' });
  // Como en Inscripción: primero se lee la huella con el lector (queda en la sesión) y luego se guarda
  async function inscribirConHuella(d) {
    const { respuesta } = await registrarHuella(admin, ctx.base, '/api/inscripcion/huella', { documento: d.documento, nombre: d.nombre });
    assert.equal(respuesta.status, 200, JSON.stringify(respuesta.datos));
    return admin.post('/api/inscripcion', d);
  }

  it('sin autorización no se registra huella ni rostro', async () => {
    const r = await inscribirConHuella({ ...base(), fecha_nacimiento: fechaHaceAnios(25) });
    assert.equal(r.status, 400);
    assert.match(r.datos.error, /consentimiento/i);
  });

  it('adulta con autorización: guarda la huella y el historial', async () => {
    const d = { ...base(), fecha_nacimiento: fechaHaceAnios(25), acepta: true };
    const r = await inscribirConHuella(d);
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const [[{ huellas }]] = await ctx.pool.query('SELECT COUNT(*) AS huellas FROM credenciales_huella_clientes WHERE cliente_id = ?', [r.datos.cliente_id]);
    assert.equal(huellas, 1, 'la huella leída quedó asociada a la nueva clienta');
    const [[c]] = await ctx.pool.query("SELECT consentimiento_biometrico, DATE_FORMAT(fecha_nacimiento, '%Y-%m-%d') f FROM clientes WHERE id = ?", [r.datos.cliente_id]);
    assert.equal(c.consentimiento_biometrico, 1);
    assert.equal(c.f, d.fecha_nacimiento);
    const [k] = await consentimientos(r.datos.cliente_id);
    assert.equal(k.accion, 'Otorgado');
    assert.equal(k.es_menor, 0);
  });

  it('menor de edad sin apoderado se rechaza; con apoderado se acepta', async () => {
    const d = { ...base(), fecha_nacimiento: fechaHaceAnios(15), acepta: true };
    const sin = await inscribirConHuella(d);
    assert.equal(sin.status, 400);
    assert.match(sin.datos.error, /15 años/);
    const mismoDni = await admin.post('/api/inscripcion', { ...d, apoderado_nombre: 'Rosa Díaz Pérez', apoderado_documento: d.documento, apoderado_parentesco: 'Madre' });
    assert.equal(mismoDni.status, 400, 'el apoderado no puede usar el DNI de la menor');
    const con = await admin.post('/api/inscripcion', { ...d, apoderado_nombre: 'Rosa Díaz Pérez', apoderado_documento: '41234567', apoderado_parentesco: 'Madre' });
    assert.equal(con.status, 200, JSON.stringify(con.datos));
    const [k] = await consentimientos(con.datos.cliente_id);
    assert.equal(k.es_menor, 1);
    assert.equal(k.edad, 15);
    assert.equal(k.apoderado_documento, '41234567');
  });

  it('sin biometría se puede inscribir sin autorización (es voluntaria)', async () => {
    const r = await admin.post('/api/inscripcion', base());
    assert.equal(r.status, 200, JSON.stringify(r.datos));
  });

  it('fechas inválidas o futuras se rechazan', async () => {
    for (const f of ['2099-01-01', '2010-02-30', 'ayer']) {
      const r = await admin.post('/api/inscripcion', { ...base(), fecha_nacimiento: f, acepta: true });
      assert.equal(r.status, 400, f);
    }
  });
});

describe('Clientas existentes', () => {
  it('no se registran patrones ni huellas sin autorización vigente', async () => {
    const c = await ctx.crearClienta();
    const { opciones } = await registrarHuella(admin, ctx.base, `/api/clientes/${c.id}/huellas`);
    assert.equal(opciones.status, 403, 'ni siquiera se pide la huella al lector');
    const p = await admin.post(`/api/clientes/${c.id}/patrones`, { patrones: [[0.1, 0.2]] });
    assert.equal(p.status, 403);
  });

  it('otorgar, registrar huella, revocar: la biometría se borra y queda el historial', async () => {
    const c = await ctx.crearClienta();
    const o = await admin.post(`/api/clientes/${c.id}/consentimiento`, { acepta: true, fecha_nacimiento: fechaHaceAnios(30) });
    assert.equal(o.status, 200, JSON.stringify(o.datos));
    assert.equal((await registrarHuella(admin, ctx.base, `/api/clientes/${c.id}/huellas`)).respuesta.status, 200);

    const sinMotivo = await admin.post(`/api/clientes/${c.id}/consentimiento/revocar`, {});
    assert.equal(sinMotivo.status, 400);
    const r = await admin.post(`/api/clientes/${c.id}/consentimiento/revocar`, { motivo: 'Lo pidió la clienta' });
    assert.equal(r.status, 200);
    assert.equal(r.datos.huellas, 1);
    const [[{ n }]] = await ctx.pool.query('SELECT COUNT(*) n FROM credenciales_huella_clientes WHERE cliente_id = ?', [c.id]);
    assert.equal(n, 0);
    const hist = await admin.get(`/api/clientes/${c.id}/consentimiento`);
    assert.deepEqual(hist.datos.map(h => h.accion), ['Revocado', 'Otorgado']);
    const [[bit]] = await ctx.pool.query("SELECT COUNT(*) n FROM bitacora WHERE accion = 'CONSENTIMIENTO' AND entidad_id = ?", [c.id]);
    assert.equal(bit.n, 2);
  });

  it('eliminar a una clienta cancela sus membresías activas y borra su biometría', async () => {
    const c = await ctx.crearClienta({ conMembresia: true });
    await admin.post(`/api/clientes/${c.id}/consentimiento`, { acepta: true, fecha_nacimiento: fechaHaceAnios(40) });
    await registrarHuella(admin, ctx.base, `/api/clientes/${c.id}/huellas`);
    const r = await admin.del(`/api/clientes/${c.id}`);
    assert.equal(r.status, 200);
    assert.equal(r.datos.membresiasCanceladas, 1);
    const [[m]] = await ctx.pool.query('SELECT estado FROM clientes_membresias WHERE cliente_id = ?', [c.id]);
    assert.equal(m.estado, 'Cancelada');
    const [[{ n }]] = await ctx.pool.query('SELECT COUNT(*) n FROM credenciales_huella_clientes WHERE cliente_id = ?', [c.id]);
    assert.equal(n, 0);
    const [[bit]] = await ctx.pool.query("SELECT descripcion FROM bitacora WHERE accion = 'ELIMINACION' AND entidad_id = ? ORDER BY id DESC LIMIT 1", [c.id]);
    assert.match(bit.descripcion, /membresía\(s\) activa\(s\) cancelada\(s\)/);
  });

  it('la recepción sin el módulo Clientes no puede registrar autorizaciones', async () => {
    const c = await ctx.crearClienta();
    const r = await recepcion.post(`/api/clientes/${c.id}/consentimiento`, { acepta: true, fecha_nacimiento: fechaHaceAnios(30) });
    assert.equal(r.status, 403);
  });
});
