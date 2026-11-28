// Módulo Delivery con portal del repartidor:
// postulación en la web -> recepción la acepta -> el repartidor entra con su celular y el PIN 1234 (lo cambia) ->
// recepción le asigna un pedido (En espera) y lo marca listo (Listo) -> él lo recoge (En camino) y su ubicación
// llega en vivo SOLO a la dueña del pedido -> lo entrega (contraentrega: cobra y entra a la caja del día).
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
// Número de operación del comprobante de Yape/Plin (obligatorio en recepción y distinto en cada pago)
const op = () => String(Math.floor(1e7 + Math.random() * 9e7));
const crypto = require('crypto');
const { io: conectar } = require('socket.io-client');
const { iniciar } = require('./helpers/entorno');

let ctx, admin, web, producto, foto, jpgEntrega;
const sufijo = () => crypto.randomBytes(3).toString('hex');
const dniNuevo = () => String(73000000 + Math.floor(Math.random() * 999999));
const celularNuevo = () => '9' + String(10000000 + Math.floor(Math.random() * 89999999));
const envio = { direccion: 'Av. Los Olivos 123, dpto 401', distrito: 'José Leonardo Ortiz', referencia: 'Frente al parque', celular: '987654321', lat: -11.9915, lng: -77.0708 };

async function verificar(correo) {
  await web.post('/api/publico/correo/codigo', { correo });
  return (await web.post('/api/publico/correo/verificar', { correo, codigo: '123456' })).datos.verificacion;
}
const postulante = (extra = {}) => {
  const dni = extra.dni || dniNuevo();
  return {
    nombres: 'Carlos Alberto', apellidos: 'Ramos Quispe', dni, celular: celularNuevo(),
    vehiculo: 'Moto', placa: '1234-AB', licencia: 'Q' + dni, soat_vigente: true, distritos: ['Chiclayo', 'la victoria'], foto, acepta_condiciones: true, ...extra
  };
};

// Postula, recepción acepta y devuelve { id, celular } y su sesión del portal (ya con el PIN cambiado)
async function nuevoRepartidor() {
  const datos = postulante();
  const p = await web.post('/api/publico/repartidores/postular', datos);
  assert.equal(p.status, 200, JSON.stringify(p.datos));
  const a = await admin.post(`/api/delivery/postulaciones/${p.datos.id}/aceptar`);
  assert.equal(a.status, 200, JSON.stringify(a.datos));
  const portal = ctx.cliente();
  assert.equal((await portal.post('/api/repartidor/ingresar', { celular: datos.celular, pin: a.datos.pin })).status, 200);
  assert.equal((await portal.post('/api/repartidor/pin', { actual: a.datos.pin, nuevo: '482671' })).status, 200);
  return { id: a.datos.id, celular: datos.celular, portal };
}

// Pedido de delivery contraentrega de una clienta con Mi cuenta abierta
async function pedidoDeClienta() {
  const c = await ctx.crearClienta({ conMembresia: true });
  const cuenta = ctx.cliente();
  assert.equal((await ctx.entrarMiCuenta(cuenta, c.dni)).status, 200);
  const correo = `rep${c.dni}@gmail.com`;
  await ctx.pool.query('UPDATE clientes SET correo = ?, telefono = ? WHERE id = ?', [correo, '987111222', c.id]);
  const r = await web.post('/api/publico/pedido', {
    documento: c.dni, telefono: '987111222', correo, verificacion: await verificar(correo),
    carrito: [{ id: producto.id, cantidad: 1 }], entrega: 'Delivery', envio, contraentrega: true, clave: crypto.randomUUID()
  });
  assert.equal(r.status, 200, JSON.stringify(r.datos));
  const [ped] = (await cuenta.get('/api/publico/mi-cuenta/pedidos')).datos;
  return { ventaId: ped.id, cuenta, cliente: c };
}

const socketDe = (sesion) => new Promise((ok, mal) => {
  const s = conectar(`${ctx.base}/delivery`, { extraHeaders: { cookie: sesion.cookie() }, transports: ['websocket'], forceNew: true });
  s.on('connect', () => ok(s));
  s.on('connect_error', mal);
});
const esperarEvento = (s, evento, ms = 4000) => new Promise((ok, mal) => {
  const t = setTimeout(() => mal(new Error(`no llegó "${evento}"`)), ms);
  s.once(evento, (d) => { clearTimeout(t); ok(d); });
});
const noLlega = (s, evento, ms = 700) => new Promise((ok, mal) => {
  const f = () => mal(new Error(`llegó "${evento}" y no debía`));
  s.once(evento, f);
  setTimeout(() => { s.off(evento, f); ok(); }, ms);
});

before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  web = ctx.cliente();
  [[producto]] = await ctx.pool.query("SELECT id, precio FROM productos WHERE nombre = 'Proteína de prueba'");
  await ctx.pool.query('UPDATE productos SET stock = 200 WHERE id = ?', [producto.id]);
  await admin.put('/api/delivery/config', { activo: true, costo: '8.50', gratis_desde: '1000' });
  const jpg = await require('sharp')({ create: { width: 60, height: 60, channels: 3, background: '#f192b9' } }).jpeg().toBuffer();
  foto = `data:image/jpeg;base64,${jpg.toString('base64')}`;
  jpgEntrega = await require('sharp')({ create: { width: 1600, height: 900, channels: 3, background: '#88aa55' } }).jpeg().toBuffer();
});
after(() => ctx.cerrar());

describe('Postulaciones de repartidores', () => {
  it('valida los datos: con moto pide placa, licencia y SOAT; siempre pide foto y distritos', async () => {
    const casos = [
      [{ placa: '' }, /placa/], [{ licencia: '' }, /licencia/], [{ soat_vigente: false }, /SOAT/],
      [{ placa: 'AAAAA' }, /placa de una moto/], [{ placa: '123456' }, /placa de una moto/], [{ vehiculo: 'Auto', placa: '1234-AB' }, /placa de un auto/],
      [{ licencia: 'ABCDEF' }, /letra seguida de tu DNI/], [{ licencia: 'Q00000001' }, /llevar tu DNI/],
      [{ foto: null }, /foto/], [{ distritos: [] }, /distrito/], [{ distritos: ['Chiclayo', 'Miraflores'] }, /Quita: Miraflores/], [{ vehiculo: 'Avión' }, /moto, bicicleta/], [{ foto: 'data:text/html;base64,PGI+' }, /imagen/], [{ acepta_condiciones: false }, /condiciones/]
    ];
    for (const [extra, error] of casos) {
      const r = await web.post('/api/publico/repartidores/postular', postulante(extra));
      assert.equal(r.status, 400, JSON.stringify(extra));
      assert.match(r.datos.error, error);
    }
    const bici = await web.post('/api/publico/repartidores/postular', postulante({ vehiculo: 'Bicicleta', placa: '', licencia: '', soat_vigente: false }));
    assert.equal(bici.status, 200, 'en bicicleta no hace falta placa, licencia ni SOAT');
    // La placa y la licencia se guardan en mayúsculas y la placa con guion, aunque se escriban de otra forma
    const d = postulante({ vehiculo: 'Auto', placa: 'a1b 234' });
    const auto = await web.post('/api/publico/repartidores/postular', { ...d, licencia: d.licencia.toLowerCase() });
    assert.equal(auto.status, 200, JSON.stringify(auto.datos));
    const [[g]] = await ctx.pool.query('SELECT placa, licencia FROM postulaciones_repartidor WHERE id = ?', [auto.datos.id]);
    assert.deepEqual([g.placa, g.licencia], ['A1B-234', 'Q' + d.dni]);
  });

  it('no se duplica: la misma persona no postula dos veces mientras esté pendiente', async () => {
    const d = postulante();
    assert.equal((await web.post('/api/publico/repartidores/postular', d)).status, 200);
    const otra = await web.post('/api/publico/repartidores/postular', d);
    assert.equal(otra.status, 409);
    assert.match(otra.datos.error, /Ya recibimos/);
  });

  it('recepción la ve con su foto, la rechaza o la acepta (el repartidor nace con un PIN temporal al azar, nunca 1234)', async () => {
    const d = postulante();
    const { datos: { id } } = await web.post('/api/publico/repartidores/postular', d);
    const lista = (await admin.get('/api/delivery/postulaciones')).datos;
    const suya = lista.find(p => p.id === id);
    assert.deepEqual([suya.vehiculo, suya.placa, suya.distritos, suya.tiene_foto], ['Moto', '1234-AB', 'Chiclayo, La Victoria', true]);
    assert.equal((await admin.crudo(`/api/delivery/postulaciones/${id}/foto`)).headers.get('content-type'), 'image/jpeg');
    assert.match(suya.condiciones_aceptadas, /entrego el efectivo al gimnasio/, 'guarda el texto de las condiciones que aceptó');
    assert.ok(suya.condiciones_aceptadas_en);

    const acepta = await admin.post(`/api/delivery/postulaciones/${id}/aceptar`);
    assert.match(acepta.datos.pin, /^\d{6}$/);
    assert.notEqual(acepta.datos.pin, '1234');
    assert.equal((await admin.post(`/api/delivery/postulaciones/${id}/aceptar`)).status, 409, 'no se acepta dos veces');
    const rep = (await admin.get('/api/delivery/repartidores')).datos.find(r => r.id === acepta.datos.id);
    assert.deepEqual([rep.nombre, rep.pin_cambiado, rep.estado], ['Carlos Alberto Ramos Quispe', false, 'Activo']);
    const yaEs = await web.post('/api/publico/repartidores/postular', d);
    assert.equal(yaEs.status, 409);
    assert.match(yaEs.datos.error, /Ya eres repartidor/);

    const otra = await web.post('/api/publico/repartidores/postular', postulante());
    assert.equal((await admin.post(`/api/delivery/postulaciones/${otra.datos.id}/rechazar`, { motivo: 'No reparte en nuestra zona' })).status, 200);
    assert.ok((await admin.get('/api/delivery/postulaciones?estado=Rechazada')).datos.some(p => p.id === otra.datos.id));
  });

  it('el panel también puede agregar un repartidor directamente (sin postulación), con PIN temporal y las mismas validaciones', async () => {
    const datos = postulante();
    delete datos.foto; // aquí la foto es opcional
    const sinPlaca = await admin.post('/api/delivery/repartidores', { ...datos, placa: '' });
    assert.equal(sinPlaca.status, 400, 'con moto pide placa');
    const r = await admin.post('/api/delivery/repartidores', datos);
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.match(String(r.datos.pin), /^\d{6}$/);
    assert.notEqual(r.datos.pin, '1234');
    assert.ok((await admin.get('/api/delivery/repartidores')).datos.some(x => x.id === r.datos.id));
    assert.equal((await admin.post('/api/delivery/repartidores', datos)).status, 409, 'no se duplica');
  });

  it('el módulo necesita el permiso "delivery"', async () => {
    // En la base de pruebas la recepcionista no tiene el módulo (en la real se le dio con la migración)
    const recepcion = await ctx.cliente().login('recepcion');
    assert.equal((await recepcion.get('/api/delivery/pedidos')).status, 403);
    assert.equal((await ctx.cliente().get('/api/delivery/pedidos')).status, 401, 'sin sesión no');
    assert.equal((await admin.get('/api/delivery/pedidos')).status, 200);
  });
});

describe('Portal del repartidor', () => {
  it('entra con celular y su PIN temporal (el 1234 no sirve); debe cambiarlo antes de ver pedidos; 5 errores lo bloquean', async () => {
    const d = postulante();
    const { datos: { id } } = await web.post('/api/publico/repartidores/postular', d);
    const { datos: { pin } } = await admin.post(`/api/delivery/postulaciones/${id}/aceptar`);
    const portal = ctx.cliente();
    assert.equal((await portal.post('/api/repartidor/ingresar', { celular: d.celular, pin: '000000' })).status, 401);
    assert.equal((await portal.post('/api/repartidor/ingresar', { celular: d.celular, pin: '1234' })).status, 401, 'quien sabe su celular no entra con 1234');
    const ok = await portal.post('/api/repartidor/ingresar', { celular: d.celular, pin });
    assert.deepEqual([ok.status, ok.datos.debe_cambiar_pin], [200, true]);
    assert.equal((await portal.get('/api/repartidor/pedidos')).status, 403, 'primero cambia el PIN');
    assert.equal((await portal.post('/api/repartidor/pin', { actual: pin, nuevo: '123456' })).status, 400);
    assert.equal((await portal.post('/api/repartidor/pin', { actual: pin, nuevo: '555555' })).status, 400, 'muy fácil');
    assert.equal((await portal.post('/api/repartidor/pin', { actual: pin, nuevo: '739104' })).status, 200);
    assert.equal((await portal.get('/api/repartidor/pedidos')).status, 200);
    assert.equal((await portal.get('/api/repartidor/yo')).datos.debe_cambiar_pin, false);

    const otro = ctx.cliente();
    for (let i = 0; i < 5; i++) await otro.post('/api/repartidor/ingresar', { celular: d.celular, pin: '000001' });
    const bloqueado = await otro.post('/api/repartidor/ingresar', { celular: d.celular, pin: '739104' });
    assert.equal(bloqueado.status, 429, 'bloqueado aunque ahora ponga el PIN correcto');

    // Recepción reinicia el PIN: lo desbloquea y la sesión abierta se cierra
    const [[rep]] = await ctx.pool.query('SELECT id FROM repartidores WHERE celular = ?', [d.celular]);
    const reinicio = await admin.post(`/api/delivery/repartidores/${rep.id}/pin`);
    assert.equal(reinicio.status, 200);
    assert.notEqual(reinicio.datos.pin, '1234');
    assert.equal((await portal.get('/api/repartidor/pedidos')).status, 401, 'con el PIN reiniciado debe volver a entrar');
    assert.equal((await otro.post('/api/repartidor/ingresar', { celular: d.celular, pin: reinicio.datos.pin })).status, 200);
  });

  it('un repartidor con su PIN antiguo de 4 números entra, pero debe crear uno de 6 antes de ver pedidos', async () => {
    const { id, celular } = await nuevoRepartidor();
    // Como quedó guardado antes del cambio: PIN de 4 elegido por él
    await ctx.pool.query('UPDATE repartidores SET pin_hash = ?, pin_cambiado = 1 WHERE id = ?', [await require('bcryptjs').hash('4826', 10), id]);
    const portal = ctx.cliente();
    const ok = await portal.post('/api/repartidor/ingresar', { celular, pin: '4826' });
    assert.deepEqual([ok.status, ok.datos.debe_cambiar_pin], [200, true]);
    assert.equal((await portal.get('/api/repartidor/pedidos')).status, 403, 'primero crea su PIN de 6');
    assert.equal((await portal.post('/api/repartidor/pin', { actual: '4826', nuevo: '4826' })).status, 400, 'el nuevo debe ser de 6');
    assert.equal((await portal.post('/api/repartidor/pin', { actual: '4826', nuevo: '123123' })).status, 400, 'repetido: muy fácil');
    assert.equal((await portal.post('/api/repartidor/pin', { actual: '4826', nuevo: '582039' })).status, 200);
    assert.equal((await portal.get('/api/repartidor/pedidos')).status, 200);
    assert.equal((await ctx.cliente().post('/api/repartidor/ingresar', { celular, pin: '4826' })).status, 401, 'el de 4 ya no sirve');
    assert.equal((await ctx.cliente().post('/api/repartidor/ingresar', { celular, pin: '12345' })).status, 400, 'ni 4 ni 6: se rechaza sin probar');
  });

  it('el pedido pasa de En espera a Listo, él lo recoge y lo entrega cobrando la contraentrega', async () => {
    const yo = await nuevoRepartidor();
    const otro = await nuevoRepartidor();
    const { ventaId } = await pedidoDeClienta();

    assert.equal((await admin.post(`/api/delivery/pedidos/${ventaId}/asignar`, { repartidor_id: yo.id })).status, 200);
    let [p] = (await yo.portal.get('/api/repartidor/pedidos')).datos.filter(x => x.id === ventaId);
    assert.deepEqual([p.etapa, p.por_cobrar > 0, p.destino_lat, p.direccion_envio], ['En espera', true, -11.9915, envio.direccion]);
    assert.equal(p.cliente_id, undefined, 'el repartidor no ve el id de la clienta');
    assert.equal((await otro.portal.get('/api/repartidor/pedidos')).datos.some(x => x.id === ventaId), false, 'el otro repartidor no lo ve');
    assert.equal((await yo.portal.post(`/api/repartidor/pedidos/${ventaId}/recoger`)).status, 409, 'todavía no está listo');

    assert.equal((await admin.post(`/api/delivery/pedidos/${ventaId}/listo`)).status, 200);
    [p] = (await yo.portal.get('/api/repartidor/pedidos')).datos.filter(x => x.id === ventaId);
    assert.equal(p.etapa, 'Listo');
    assert.equal((await otro.portal.post(`/api/repartidor/pedidos/${ventaId}/recoger`)).status, 403, 'no es suyo');
    assert.equal((await yo.portal.post(`/api/repartidor/pedidos/${ventaId}/recoger`)).status, 200);
    assert.equal((await admin.post(`/api/delivery/pedidos/${ventaId}/asignar`, { repartidor_id: otro.id })).status, 409, 'ya salió: no se reasigna');

    const sinFoto = await yo.portal.post(`/api/repartidor/pedidos/${ventaId}/entregar`, { metodo_pago: 'Yape', operacion: op() });
    assert.equal(sinFoto.status, 400);
    assert.match(sinFoto.datos.error, /foto de la entrega/, 'sin foto no se marca entregado');
    assert.equal((await otro.portal.binario(`/api/repartidor/pedidos/${ventaId}/foto`, jpgEntrega, 'image/jpeg')).status, 403, 'el otro no sube fotos a pedidos ajenos');
    assert.equal((await yo.portal.binario(`/api/repartidor/pedidos/${ventaId}/foto`, Buffer.from('no es una imagen, solo texto de relleno '.repeat(5)), 'image/jpeg')).status, 400);
    assert.equal((await yo.portal.binario(`/api/repartidor/pedidos/${ventaId}/foto`, jpgEntrega, 'image/jpeg')).status, 200);
    const sinMetodo = await yo.portal.post(`/api/repartidor/pedidos/${ventaId}/entregar`, {});
    assert.equal(sinMetodo.status, 400);
    assert.equal((await yo.portal.post(`/api/repartidor/pedidos/${ventaId}/entregar`, { metodo_pago: 'Yape', operacion: op() })).status, 200);
    const [[v]] = await ctx.pool.query('SELECT v.entrega, v.repartidor_id, p.estado, p.metodo_pago FROM ventas v JOIN pagos p ON p.id = v.pago_id WHERE v.id = ?', [ventaId]);
    assert.deepEqual([v.entrega, v.repartidor_id, v.estado, v.metodo_pago], ['Entregado', yo.id, 'Pagado', 'Yape']);

    // Historial: lo cuenta hoy, en la semana, el mes y el total, con lo cobrado; el otro repartidor no lo ve
    const h = (await yo.portal.get('/api/repartidor/historial?periodo=semana')).datos;
    assert.deepEqual(h.resumen, { hoy: 1, semana: 1, mes: 1, total: 1, cobrado: h.pedidos[0].total });
    assert.deepEqual([h.cantidad, h.pedidos.length, h.pedidos[0].id, h.pedidos[0].metodo_pago, h.paginas], [1, 1, ventaId, 'Yape', 1]);
    assert.equal(h.pedidos[0].celular_envio, undefined, 'en el historial ya no ve el celular de la clienta');
    assert.equal((await yo.portal.get('/api/repartidor/historial?periodo=todo&pagina=2')).datos.pedidos.length, 0);
    assert.equal((await yo.portal.get('/api/repartidor/historial?periodo=siempre')).status, 400);
    assert.equal((await otro.portal.get('/api/repartidor/historial?periodo=todo')).datos.resumen.total, 0);
  });

  it('con el pago en línea sin aprobar, recepción no puede marcarlo listo (sigue en espera)', async () => {
    const { ventaId } = await pedidoDeClienta();
    await ctx.pool.query("UPDATE ventas v JOIN pagos p ON p.id = v.pago_id SET v.contraentrega = 0, p.estado = 'Pendiente' WHERE v.id = ?", [ventaId]);
    const r = await admin.post(`/api/delivery/pedidos/${ventaId}/listo`);
    assert.equal(r.status, 409);
    assert.match(r.datos.error, /queda en espera/);
  });
});

describe('Ubicación en vivo (WebSocket)', () => {
  it('llega solo a la dueña del pedido y solo mientras va En camino', async () => {
    const yo = await nuevoRepartidor();
    const { ventaId, cuenta } = await pedidoDeClienta();
    const ajena = await pedidoDeClienta(); // otra clienta
    await admin.post(`/api/delivery/pedidos/${ventaId}/asignar`, { repartidor_id: yo.id });
    await admin.post(`/api/delivery/pedidos/${ventaId}/listo`);

    const sClienta = await socketDe(cuenta);
    const sAjena = await socketDe(ajena.cuenta);
    const sRepartidor = await socketDe(yo.portal);
    try {
      sClienta.emit('seguir', { venta_id: ventaId });
      const seg = await esperarEvento(sClienta, 'seguimiento');
      assert.deepEqual([seg.entrega, seg.ubicacion, seg.destino], ['Por enviar', null, { lat: -11.9915, lng: -77.0708 }]);
      assert.equal(seg.repartidor.nombre, 'Carlos Alberto');
      sAjena.emit('seguir', { venta_id: ventaId });
      assert.match((await esperarEvento(sAjena, 'seguimiento')).error, /No encontramos/, 'otra clienta no puede seguirlo');

      // Antes de recogerlo: su ubicación no llega a la clienta
      sRepartidor.emit('ubicacion', { lat: -11.99, lng: -77.06 });
      await noLlega(sClienta, 'ubicacion');

      await yo.portal.post(`/api/repartidor/pedidos/${ventaId}/recoger`);
      await new Promise(r => setTimeout(r, 3100)); // una ubicación cada 3 segundos como mucho
      const llega = esperarEvento(sClienta, 'ubicacion');
      const ajenaNo = noLlega(sAjena, 'ubicacion', 1000);
      sRepartidor.emit('ubicacion', { lat: -11.995, lng: -77.065 });
      assert.deepEqual(await llega, { venta_id: ventaId, lat: -11.995, lng: -77.065, en: (await llega).en });
      await ajenaNo;
      const http = (await cuenta.get(`/api/publico/mi-cuenta/pedidos/${ventaId}/seguimiento`)).datos;
      assert.deepEqual([http.ubicacion.lat, http.ubicacion.lng], [-11.995, -77.065], 'al abrir Mi cuenta ve la última ubicación');
      // La hora va con zona (ISO): la página calcula bien hace cuánto fue y no dice "En vivo" si es vieja
      assert.match(http.ubicacion.en, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
      assert.ok(Math.abs(Date.now() - new Date(http.ubicacion.en).getTime()) < 60000, 'la hora es la de ahora');
      assert.equal((await ajena.cuenta.get(`/api/publico/mi-cuenta/pedidos/${ventaId}/seguimiento`)).status, 404);
      assert.equal((await cuenta.crudo(`/api/publico/mi-cuenta/repartidor/${yo.id}/foto`)).status, 200, 've la foto de quien lo lleva');
      assert.equal((await ajena.cuenta.crudo(`/api/publico/mi-cuenta/repartidor/${yo.id}/foto`)).status, 404);
    } finally { sClienta.close(); sAjena.close(); sRepartidor.close(); }
  });
});

describe('Ubicación en vivo en la app del celular (token, sin cookie)', () => {
  it('con el token de la app sigue su pedido; con un token inventado, no', async () => {
    const { ventaId, cliente } = await pedidoDeClienta();
    const app = await ctx.entrarMiCuenta(ctx.cliente(), cliente.dni, { app: true });
    assert.ok(app.datos.token, 'la app recibe su token');
    const conToken = (token) => new Promise((ok, mal) => {
      const s = conectar(`${ctx.base}/delivery`, { auth: { token }, transports: ['websocket'], forceNew: true });
      s.on('connect', () => ok(s));
      s.on('connect_error', mal);
    });
    const buena = await conToken(app.datos.token);
    const falsa = await conToken('x'.repeat(40));
    try {
      buena.emit('seguir', { venta_id: ventaId });
      const seg = await esperarEvento(buena, 'seguimiento');
      assert.deepEqual([seg.id, seg.entrega], [ventaId, 'Por enviar']);
      falsa.emit('seguir', { venta_id: ventaId });
      assert.match((await esperarEvento(falsa, 'seguimiento')).error, /No encontramos/);
    } finally { buena.close(); falsa.close(); }
  });
});

describe('Repartidores en el panel', () => {
  it('no se desactiva ni elimina con pedidos sin entregar; eliminarlo borra su foto', async () => {
    const yo = await nuevoRepartidor();
    const { ventaId } = await pedidoDeClienta();
    await admin.post(`/api/delivery/pedidos/${ventaId}/asignar`, { repartidor_id: yo.id });
    assert.equal((await admin.del(`/api/delivery/repartidores/${yo.id}`)).status, 409);
    assert.equal((await admin.put(`/api/delivery/repartidores/${yo.id}`, { estado: 'Inactivo' })).status, 409);
    await admin.post(`/api/delivery/pedidos/${ventaId}/asignar`, { repartidor_id: null });
    assert.equal((await admin.put(`/api/delivery/repartidores/${yo.id}`, { estado: 'Inactivo' })).status, 200);
    assert.equal((await yo.portal.get('/api/repartidor/pedidos')).status, 401, 'desactivado: su sesión se cierra');
    assert.equal((await admin.post(`/api/delivery/pedidos/${ventaId}/asignar`, { repartidor_id: yo.id })).status, 404, 'no se asigna a un inactivo');
    assert.equal((await admin.del(`/api/delivery/repartidores/${yo.id}`)).status, 200);
    const [[r]] = await ctx.pool.query('SELECT estado, foto FROM repartidores WHERE id = ?', [yo.id]);
    assert.deepEqual([r.estado, r.foto], ['Eliminado', null]);
  });

  it('el QR abre el portal del repartidor', async () => {
    const r = await admin.crudo('/api/delivery/qr');
    assert.equal(r.headers.get('content-type'), 'image/png');
    assert.match(r.headers.get('x-portal-url'), /\/repartidor$/);
  });
});

describe('Postulación: foto "bomba"', () => {
  it('una imagen liviana pero gigante en píxeles se rechaza sin colgar el servidor', async () => {
    const bomba = await require('sharp')({ create: { width: 9000, height: 9000, channels: 3, background: '#ffffff' } }).png({ compressionLevel: 9 }).toBuffer();
    assert.ok(bomba.length < 6 * 1024 * 1024, 'pesa poco');
    const r = await web.post('/api/publico/repartidores/postular', postulante({ foto: `data:image/png;base64,${bomba.toString('base64')}` }));
    assert.equal(r.status, 400);
    assert.match(r.datos.error, /No pudimos leer la foto/);
  });
});

describe('Condiciones para repartidores', () => {
  it('el gimnasio las cambia en Delivery -> Configuración; la web las muestra y cada postulación guarda las que aceptó', async () => {
    const antes = (await admin.get('/api/delivery/config')).datos;
    try {
      const texto = '- Llego puntual.\n- Cuido los productos.';
      const g = await admin.put('/api/delivery/config', { ...antes, condiciones_repartidor: texto });
      assert.equal(g.status, 200, JSON.stringify(g.datos));
      assert.equal((await web.get('/api/publico/delivery')).datos.condiciones_repartidor, texto);
      const { datos: { id } } = await web.post('/api/publico/repartidores/postular', postulante());
      const [[p]] = await ctx.pool.query('SELECT condiciones_aceptadas FROM postulaciones_repartidor WHERE id = ?', [id]);
      assert.equal(p.condiciones_aceptadas, texto);
      assert.equal((await admin.put('/api/delivery/config', { ...antes, condiciones_repartidor: '<script>' })).status, 400);
      assert.equal((await admin.put('/api/delivery/config', { ...antes, condiciones_repartidor: 'x'.repeat(4001) })).status, 400);
      // Vacío = vuelven las de por defecto
      assert.match((await admin.put('/api/delivery/config', { ...antes, condiciones_repartidor: '  ' })).datos.condiciones_repartidor, /SOAT/);
    } finally { await admin.put('/api/delivery/config', antes); }
  });
});

// Pedido del 20/11/2026: foto de la entrega y rendición del efectivo que cobra el repartidor
describe('Foto de la entrega y rendición del repartidor', () => {
  // Lleva un pedido contraentrega hasta "En camino" con el repartidor dado
  async function enCamino(yo) {
    const pedido = await pedidoDeClienta();
    await admin.post(`/api/delivery/pedidos/${pedido.ventaId}/asignar`, { repartidor_id: yo.id });
    await admin.post(`/api/delivery/pedidos/${pedido.ventaId}/listo`);
    assert.equal((await yo.portal.post(`/api/repartidor/pedidos/${pedido.ventaId}/recoger`)).status, 200);
    assert.equal((await yo.portal.binario(`/api/repartidor/pedidos/${pedido.ventaId}/foto`, jpgEntrega, 'image/jpeg')).status, 200);
    return pedido;
  }
  const esperado = async () => (await admin.get('/api/caja')).datos.actual;

  it('la foto se achica, la ve recepción y SOLO la dueña del pedido en Mi cuenta', async () => {
    const yo = await nuevoRepartidor();
    const { ventaId, cuenta } = await enCamino(yo);
    assert.equal((await yo.portal.post(`/api/repartidor/pedidos/${ventaId}/entregar`, { metodo_pago: 'Tarjeta' })).status, 200, 'acepta tarjeta (POS) al recibir');
    const panel = await admin.crudo(`/api/delivery/pedidos/${ventaId}/foto-entrega`);
    assert.equal(panel.headers.get('content-type'), 'image/jpeg');
    const meta = await require('sharp')(Buffer.from(await panel.arrayBuffer())).metadata();
    assert.ok(meta.width <= 1280 && meta.height <= 1280, 'se guarda achicada');
    const [ped] = (await cuenta.get('/api/publico/mi-cuenta/pedidos')).datos.filter(p => p.id === ventaId);
    assert.equal(ped.con_foto, true);
    assert.equal((await cuenta.crudo(`/api/publico/mi-cuenta/pedidos/${ventaId}/foto-entrega`)).status, 200);
    const ajena = await pedidoDeClienta();
    assert.equal((await ajena.cuenta.crudo(`/api/publico/mi-cuenta/pedidos/${ventaId}/foto-entrega`)).status, 404, 'otra clienta no la ve');
    assert.equal((await ctx.cliente().crudo(`/api/publico/mi-cuenta/pedidos/${ventaId}/foto-entrega`)).status, 404);
    const [lista] = (await admin.get('/api/delivery/pedidos')).datos.filter(p => p.id === ventaId);
    assert.equal(lista.tiene_foto, true);
  });

  it('Entregados por fecha: trae los de ese día aunque sean de hace más de una semana y rechaza fechas inválidas', async () => {
    const yo = await nuevoRepartidor();
    const { ventaId } = await enCamino(yo);
    assert.equal((await yo.portal.post(`/api/repartidor/pedidos/${ventaId}/entregar`, { metodo_pago: 'Tarjeta' })).status, 200);
    await ctx.pool.query("UPDATE ventas SET entregado_en = '2026-10-05 15:20:00' WHERE id = ?", [ventaId]);
    const ese = await admin.get('/api/delivery/entregados?fecha=2026-10-05');
    assert.equal(ese.status, 200);
    assert.ok(ese.datos.some(p => p.id === ventaId && p.etapa === 'Entregado'));
    assert.ok(!(await admin.get('/api/delivery/entregados?fecha=2026-10-06')).datos.some(p => p.id === ventaId), 'otro día no');
    assert.ok(!(await admin.get('/api/delivery/pedidos')).datos.some(p => p.id === ventaId), 'el tablero solo trae la última semana');
    assert.equal((await admin.get('/api/delivery/entregados?fecha=ayer')).status, 400);
    assert.equal((await ctx.cliente().get('/api/delivery/entregados?fecha=2026-10-05')).status, 401, 'sin sesión no');
  });

  it('el efectivo queda en manos del repartidor hasta que recepción recibe su rendición; Yape y tarjeta no se rinden en efectivo', async (t) => {
    // Otra prueba (negocio) cierra la caja de hoy: la rendición necesita la caja abierta
    const hoy = require('../src/utils/constantes').fechaLocal();
    const [[cierre]] = await ctx.pool.query('SELECT id FROM cierres_caja WHERE fecha = ?', [hoy]);
    if (cierre) {
      await ctx.pool.query("UPDATE cierres_caja SET fecha = '2000-01-02' WHERE id = ?", [cierre.id]);
      t.after(() => ctx.pool.query('UPDATE cierres_caja SET fecha = ? WHERE id = ?', [hoy, cierre.id]));
    }
    const yo = await nuevoRepartidor();
    const antes = await esperado();
    const a = await enCamino(yo);
    const b = await enCamino(yo);
    const c = await enCamino(yo);
    const total = async (id) => Number((await ctx.pool.query('SELECT total FROM ventas WHERE id = ?', [id]))[0][0].total);
    const [ta, tb, tc] = [await total(a.ventaId), await total(b.ventaId), await total(c.ventaId)];
    assert.equal((await yo.portal.post(`/api/repartidor/pedidos/${a.ventaId}/entregar`, { metodo_pago: 'Efectivo' })).status, 200);
    assert.equal((await yo.portal.post(`/api/repartidor/pedidos/${b.ventaId}/entregar`, { metodo_pago: 'Yape', operacion: op() })).status, 200);
    const mitad = Math.round(tc * 50) / 100;
    const mixto = await yo.portal.post(`/api/repartidor/pedidos/${c.ventaId}/entregar`, { metodo_pago: 'Mixto', partes: [{ metodo_pago: 'Efectivo', monto: mitad }, { metodo_pago: 'Tarjeta', monto: Math.round((tc - mitad) * 100) / 100 }] });
    assert.equal(mixto.status, 200, JSON.stringify(mixto.datos));
    const efectivo = Math.round((ta + mitad) * 100) / 100;

    // Hasta que lo rinde, la caja lo señala y no deja cerrar
    let caja = await esperado();
    assert.equal(caja.esperadoEfectivo, antes.esperadoEfectivo, 'se suma recién con la rendición (lo contado)');
    assert.equal(caja.porRendir.find(x => x.id === yo.id).efectivo, efectivo);
    const intento = await admin.post('/api/caja/cerrar', { declarado_efectivo: caja.esperadoEfectivo });
    assert.equal(intento.status, 409, 'no se cierra con rendiciones pendientes');
    assert.match(intento.datos.error, /recibe la rendición de Carlos Alberto/);

    // Su portal: lo que cobró hoy y lo que debe
    const suyo = (await yo.portal.get('/api/repartidor/rendicion')).datos;
    assert.deepEqual([suyo.hoy.entregados, suyo.por_rendir.pedidos, suyo.por_rendir.efectivo, suyo.por_rendir.yape_plin, suyo.por_rendir.tarjeta],
      [3, 3, efectivo, tb, Math.round((tc - mitad) * 100) / 100]);

    // Recepción: pendiente por repartidor y detalle con sus pedidos
    const [pend] = (await admin.get('/api/delivery/rendiciones/pendientes')).datos.filter(x => x.repartidor_id === yo.id);
    assert.equal(pend.efectivo, efectivo);
    const det = (await admin.get(`/api/delivery/rendiciones/pendientes/${yo.id}`)).datos;
    assert.deepEqual(det.pedidos.map(p => p.id).sort(), [a.ventaId, b.ventaId, c.ventaId].sort());

    // Si falta dinero hay que explicarlo
    const sinMotivo = await admin.post(`/api/delivery/rendiciones/${yo.id}/recibir`, { efectivo_recibido: efectivo - 1 });
    assert.equal(sinMotivo.status, 400);
    assert.match(sinMotivo.datos.error, /explica la diferencia/);
    const r = await admin.post(`/api/delivery/rendiciones/${yo.id}/recibir`, { efectivo_recibido: efectivo - 1, observaciones: 'dio vuelto de más' });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.deepEqual([r.datos.pedidos, r.datos.diferencia], [3, -1]);
    assert.equal((await admin.post(`/api/delivery/rendiciones/${yo.id}/recibir`, { efectivo_recibido: 0 })).status, 409, 'ya no debe nada');

    // Ahora sí entra a la caja de hoy (lo contado)
    caja = await esperado();
    assert.equal(caja.esperadoEfectivo, Math.round((antes.esperadoEfectivo + efectivo - 1) * 100) / 100);
    assert.ok(caja.rendiciones.some(x => x.id === r.datos.id));
    assert.equal(caja.porRendir.some(x => x.id === yo.id), false);
    assert.equal((await yo.portal.get('/api/repartidor/rendicion')).datos.por_rendir.efectivo, 0);

    // Historial por día y de rendiciones
    const h = (await admin.get(`/api/delivery/rendiciones/historial?repartidor_id=${yo.id}`)).datos;
    assert.deepEqual([h.dias.length, h.dias[0].entregados, h.dias[0].efectivo, h.dias[0].debe], [1, 3, efectivo, 0]);
    assert.deepEqual([h.rendiciones.length, h.rendiciones[0].efectivo_recibido, h.rendiciones[0].observaciones], [1, efectivo - 1, 'dio vuelto de más']);
    assert.equal((await admin.get(`/api/delivery/rendiciones/${r.datos.id}`)).datos.pedidos.length, 3);
    const dia = (await admin.get(`/api/delivery/rendiciones/dia?repartidor_id=${yo.id}&fecha=${h.dias[0].dia}`)).datos;
    assert.equal(dia.pedidos.every(p => p.rendido && p.tiene_foto), true);
  });

  it('rinde en partes: una parte en efectivo y otra por Yape/Plin al gimnasio; cuadra con la suma y a la caja solo entra el efectivo', async (t) => {
    const hoy = require('../src/utils/constantes').fechaLocal();
    const [[cierre]] = await ctx.pool.query('SELECT id FROM cierres_caja WHERE fecha = ?', [hoy]);
    if (cierre) {
      await ctx.pool.query("UPDATE cierres_caja SET fecha = '2000-01-03' WHERE id = ?", [cierre.id]);
      t.after(() => ctx.pool.query('UPDATE cierres_caja SET fecha = ? WHERE id = ?', [hoy, cierre.id]));
    }
    const yo = await nuevoRepartidor();
    const a = await enCamino(yo);
    const b = await enCamino(yo);
    for (const x of [a, b]) assert.equal((await yo.portal.post(`/api/repartidor/pedidos/${x.ventaId}/entregar`, { metodo_pago: 'Efectivo' })).status, 200);
    const debe = (await admin.get(`/api/delivery/rendiciones/pendientes/${yo.id}`)).datos.resumen.efectivo;
    const antes = await esperado();
    const enEfectivo = Math.round(debe * 50) / 100;
    const enYape = Math.round((debe - enEfectivo) * 100) / 100;
    const url = `/api/delivery/rendiciones/${yo.id}/recibir`;
    // El Yape necesita su número de operación
    const sinOp = await admin.post(url, { efectivo_recibido: enEfectivo, yape_recibido: enYape });
    assert.equal(sinOp.status, 400);
    assert.match(sinOp.datos.error, /número de operación/);
    assert.equal((await admin.post(url, { efectivo_recibido: enEfectivo, yape_recibido: enYape, yape_operacion: '111111' })).status, 400, 'todos iguales no');
    // Solo el efectivo no cuadra: falta explicar
    assert.equal((await admin.post(url, { efectivo_recibido: enEfectivo })).status, 400);
    const operacion = op();
    const r = await admin.post(url, { efectivo_recibido: enEfectivo, yape_recibido: enYape, yape_operacion: operacion });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.deepEqual([r.datos.recibido, r.datos.yape_recibido, r.datos.diferencia], [enEfectivo, enYape, 0], 'cuadra con efectivo + Yape/Plin');
    // A la caja física solo entra el efectivo; el Yape se informa aparte
    const caja = await esperado();
    assert.equal(caja.esperadoEfectivo, Math.round((antes.esperadoEfectivo + enEfectivo) * 100) / 100);
    assert.equal(caja.rendidoPorYape, Math.round(((antes.rendidoPorYape || 0) + enYape) * 100) / 100);
    const h = (await admin.get(`/api/delivery/rendiciones/historial?repartidor_id=${yo.id}`)).datos;
    assert.deepEqual([h.rendiciones[0].efectivo_recibido, h.rendiciones[0].yape_recibido, h.rendiciones[0].yape_operacion], [enEfectivo, enYape, operacion]);
    // La misma operación no sirve en otra rendición
    const c = await enCamino(yo);
    assert.equal((await yo.portal.post(`/api/repartidor/pedidos/${c.ventaId}/entregar`, { metodo_pago: 'Efectivo' })).status, 200);
    const repetida = await admin.post(url, { efectivo_recibido: 0, yape_recibido: 1, yape_operacion: operacion, observaciones: 'prueba repetida' });
    assert.equal(repetida.status, 409);
  });

  it('historial del repartidor en el panel: resumen, por día, lo que lleva ahora y pedidos paginados con búsqueda', async () => {
    const yo = await nuevoRepartidor();
    const a = await enCamino(yo);
    const b = await enCamino(yo);
    await yo.portal.post(`/api/repartidor/pedidos/${a.ventaId}/entregar`, { metodo_pago: 'Efectivo' });
    await yo.portal.post(`/api/repartidor/pedidos/${b.ventaId}/entregar`, { metodo_pago: 'Tarjeta' });
    const c = await enCamino(yo); // sigue en camino
    const total = async (id) => Number((await ctx.pool.query('SELECT total FROM ventas WHERE id = ?', [id]))[0][0].total);
    const [ta, tb, tc] = [await total(a.ventaId), await total(b.ventaId), await total(c.ventaId)];

    const h = (await admin.get(`/api/delivery/repartidores/${yo.id}/historial`)).datos;
    assert.equal(h.repartidor.id, yo.id);
    assert.deepEqual([h.resumen.entregas, h.resumen.valor, h.resumen.dias_trabajados, h.resumen.promedio_dia], [2, Math.round((ta + tb) * 100) / 100, 1, 2]);
    assert.deepEqual([h.resumen.efectivo, h.resumen.tarjeta, h.resumen.debe], [ta, tb, ta]);
    assert.deepEqual([h.resumen.en_camino, h.resumen.valor_en_camino], [1, tc]);
    assert.equal(h.dias.length, 1);
    assert.deepEqual(h.pedidos.map(p => p.id).sort(), [a.ventaId, b.ventaId].sort());
    assert.equal(h.pedidos.find(p => p.id === a.ventaId).rendido, false);
    const busca = (await admin.get(`/api/delivery/repartidores/${yo.id}/historial?buscar=%23${b.ventaId}`)).datos;
    assert.deepEqual([busca.cantidad, busca.pedidos[0].id], [1, b.ventaId]);
    const viejo = (await admin.get(`/api/delivery/repartidores/${yo.id}/historial?desde=2026-01-01&hasta=2026-01-31`)).datos;
    assert.equal(viejo.resumen.entregas, 0);
    assert.equal((await admin.get(`/api/delivery/repartidores/${yo.id}/historial?desde=2099-01-01`)).status, 400);
    assert.equal((await admin.get('/api/delivery/repartidores/999999/historial')).status, 404);
  });
});
