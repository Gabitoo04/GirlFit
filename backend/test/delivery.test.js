// Delivery de la tienda web con seguimiento (pedido del docente): envío con costo fijo y gratis desde un monto;
// Por enviar -> En camino (quién lo lleva) -> Entregado; la clienta lo sigue en Mi cuenta. Pago en línea o
// contraentrega (efectivo/Yape al recibir: entra a la caja del día en que se entrega).
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { iniciar } = require('./helpers/entorno');

let ctx, admin, web, producto;
const correoNuevo = () => `delivery.${crypto.randomBytes(4).toString('hex')}@gmail.com`;
const vencimiento = () => `12/${String((new Date().getFullYear() + 3) % 100).padStart(2, '0')}`;
const tokenTarjeta = async () => (await web.post('/api/publico/pasarela/tokenizar', { metodo: 'Tarjeta', numero: '4111111111111111', vencimiento: vencimiento(), cvv: '123' })).datos.token;
const envio = { direccion: 'Av. Los Olivos 123, dpto 401', distrito: 'José Leonardo Ortiz', referencia: 'Frente al parque', celular: '987654321' };

async function verificar(correo) {
  await web.post('/api/publico/correo/codigo', { correo });
  return (await web.post('/api/publico/correo/verificar', { correo, codigo: '123456' })).datos.verificacion;
}
async function pedir(extra) {
  const correo = correoNuevo();
  const dni = String(78300000 + Math.floor(Math.random() * 99999));
  return web.post('/api/publico/pedido', {
    documento: dni, nombres: 'Compradora', apellidos: 'Delivery Paz', nombre: 'Compradora Delivery Paz', telefono: '923456789', correo,
    verificacion: await verificar(correo), carrito: [{ id: producto.id, cantidad: 1 }], clave: crypto.randomUUID(), ...extra
  });
}
const ventaDe = async (comprobante) => (await ctx.pool.query(
  'SELECT v.*, p.estado AS estado_pago, p.metodo_pago, p.canal, p.monto FROM ventas v JOIN pagos p ON p.id = v.pago_id WHERE p.comprobante = ?', [comprobante]))[0][0];

before(async () => {
  ctx = await iniciar();
  admin = await ctx.cliente().login('admin');
  web = ctx.cliente();
  [[producto]] = await ctx.pool.query("SELECT id, precio FROM productos WHERE nombre = 'Proteína de prueba'");
  await ctx.pool.query('UPDATE productos SET stock = 200 WHERE id = ?', [producto.id]);
});
after(() => ctx.cerrar());

describe('Delivery', () => {
  it('el panel configura el costo y desde cuánto es gratis; la web lo lee', async () => {
    const r = await admin.put('/api/ventas/delivery/config', { activo: true, costo: '8.50', gratis_desde: '1000' });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const { distritos, condiciones_repartidor, costos_distrito, ...resto } = (await web.get('/api/publico/delivery')).datos;
    assert.deepEqual(resto, { activo: true, costo: 8.5, gratis_desde: 1000 });
    assert.ok(distritos.includes('Chiclayo') && distritos.includes('José Leonardo Ortiz'), 'por defecto, Chiclayo y alrededores');
    assert.match(condiciones_repartidor, /SOAT/, 'trae las condiciones para repartidores');
    assert.equal((await admin.put('/api/ventas/delivery/config', { activo: true, costo: '-1', gratis_desde: '' })).status, 400);
    // Vacío = el envío nunca es gratis (no vuelve al monto por defecto)
    await admin.put('/api/ventas/delivery/config', { activo: true, costo: '8.50', gratis_desde: '' });
    assert.equal((await web.get('/api/publico/delivery')).datos.gratis_desde, null);
    await admin.put('/api/ventas/delivery/config', { activo: true, costo: '8.50', gratis_desde: '1000' });
  });

  it('solo llega a los distritos de la lista (editable en el panel); sin tildes también vale', async () => {
    const fuera = await pedir({ entrega: 'Delivery', envio: { ...envio, distrito: 'Miraflores' }, contraentrega: true });
    assert.equal(fuera.status, 400);
    assert.match(fuera.datos.error, /llega solo a Chiclayo, José Leonardo Ortiz/);
    const sinTilde = await pedir({ entrega: 'Delivery', envio: { ...envio, distrito: 'jose leonardo ortiz' }, contraentrega: true });
    assert.equal(sinTilde.status, 200, JSON.stringify(sinTilde.datos));
    assert.equal((await ventaDe(sinTilde.datos.comprobante)).distrito_envio, 'José Leonardo Ortiz', 'se guarda con el nombre de la lista');
    // El panel cambia la lista (uno por renglón); vacía no se acepta
    assert.equal((await admin.put('/api/ventas/delivery/config', { activo: true, costo: '8.50', gratis_desde: '1000', distritos: '' })).status, 400);
    const r = await admin.put('/api/ventas/delivery/config', { activo: true, costo: '8.50', gratis_desde: '1000', distritos: 'Chiclayo\nPimentel\n chiclayo ' });
    assert.deepEqual(r.datos.distritos, ['Chiclayo', 'Pimentel'], 'sin repetidos ni espacios');
    assert.equal((await pedir({ entrega: 'Delivery', envio, contraentrega: true })).status, 400, 'José Leonardo Ortiz ya no está');
    // Editar el costo sin mandar distritos no los borra
    await admin.put('/api/ventas/delivery/config', { activo: true, costo: '8.50', gratis_desde: '1000' });
    assert.deepEqual((await web.get('/api/publico/delivery')).datos.distritos, ['Chiclayo', 'Pimentel']);
    await admin.put('/api/ventas/delivery/config', { activo: true, costo: '8.50', gratis_desde: '1000', distritos: require('../src/services/deliveryService').DISTRITOS_POR_DEFECTO });
  });

  it('cada distrito puede tener su propio costo de envío (vacío = el general); la cotización y el pedido lo usan', async () => {
    const base = { activo: true, costo: '8.50', gratis_desde: '1000' };
    try {
      const g = await admin.put('/api/ventas/delivery/config', { ...base, costos_distrito: { Pimentel: '12', 'jose leonardo ortiz': '5', Chiclayo: '', Miraflores: '3' } });
      assert.equal(g.status, 200, JSON.stringify(g.datos));
      assert.deepEqual(g.datos.costos_distrito, { 'José Leonardo Ortiz': 5, Pimentel: 12 }, 'con el nombre de la lista; vacíos y fuera de la lista no se guardan');
      assert.deepEqual((await web.get('/api/publico/delivery')).datos.costos_distrito, { 'José Leonardo Ortiz': 5, Pimentel: 12 });
      assert.equal((await admin.put('/api/ventas/delivery/config', { ...base, costos_distrito: { Pimentel: '-2' } })).status, 400);

      const cotizar = async (distrito) => {
        const correo = correoNuevo();
        return (await web.post('/api/publico/pedido/cotizar', { documento: String(78300000 + Math.floor(Math.random() * 99999)), nombres: 'Compradora', apellidos: 'Delivery Paz', nombre: 'Compradora Delivery Paz', telefono: '923456789', correo,
          verificacion: await verificar(correo), carrito: [{ id: producto.id, cantidad: 1 }], entrega: 'Delivery', ...(distrito ? { envio: { distrito } } : {}) })).datos;
      };
      { const q = await cotizar('Pimentel'); assert.equal(q.envio, 12, JSON.stringify(q)); }
      assert.equal((await cotizar('Chiclayo')).envio, 8.5, 'sin costo propio: el general');
      assert.equal((await cotizar()).envio, 8.5, 'sin distrito todavía: el general');

      const r = await pedir({ entrega: 'Delivery', envio, contraentrega: true });
      assert.equal(r.status, 200, JSON.stringify(r.datos));
      const v = await ventaDe(r.datos.comprobante);
      assert.deepEqual([Number(v.costo_envio), Number(v.monto)], [5, +(Number(producto.precio) + 5).toFixed(2)]);

      // Editar sin mandar los costos los conserva; el envío gratis vale para todos
      await admin.put('/api/ventas/delivery/config', { ...base, gratis_desde: '1' });
      assert.equal((await cotizar('Pimentel')).envio, 0);
      assert.equal((await admin.get('/api/ventas/delivery/config')).datos.costos_distrito.Pimentel, 12);
    } finally { await admin.put('/api/ventas/delivery/config', { ...base, costos_distrito: {} }); }
  });

  it('pagado en línea: suma el envío, queda Por enviar y recepción lo lleva a En camino y Entregado', async () => {
    const r = await pedir({ entrega: 'Delivery', envio, token: await tokenTarjeta() });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const total = +(Number(producto.precio) + 8.5).toFixed(2);
    assert.equal(r.datos.monto, total, 'productos + S/ 8.50 de envío');
    let v = await ventaDe(r.datos.comprobante);
    assert.deepEqual([v.entrega, v.tipo_entrega, v.distrito_envio, Number(v.costo_envio), v.estado_pago], ['Por enviar', 'Delivery', 'José Leonardo Ortiz', 8.5, 'Pagado']);

    const lista = (await admin.get('/api/ventas/pedidos-web')).datos;
    assert.ok(lista.some(p => p.id === v.id && p.entrega === 'Por enviar' && p.direccion_envio === envio.direccion), 'recepción lo ve con la dirección');

    assert.equal((await admin.post(`/api/ventas/${v.id}/entregar`)).status, 409, 'no se entrega sin salir antes');
    assert.equal((await admin.post(`/api/ventas/${v.id}/enviar`, {})).status, 400, 'hay que anotar quién lo lleva');
    assert.equal((await admin.post(`/api/ventas/${v.id}/enviar`, { repartidor: 'Carlos (moto)' })).status, 200);
    v = await ventaDe(r.datos.comprobante);
    assert.deepEqual([v.entrega, v.repartidor], ['En camino', 'Carlos (moto)']);
    assert.equal((await admin.post(`/api/ventas/${v.id}/entregar`)).status, 200);
    v = await ventaDe(r.datos.comprobante);
    assert.equal(v.entrega, 'Entregado');
  });

  it('gratis desde el monto configurado', async () => {
    await admin.put('/api/ventas/delivery/config', { activo: true, costo: '8.50', gratis_desde: String(producto.precio) });
    const r = await pedir({ entrega: 'Delivery', envio, token: await tokenTarjeta() });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal(r.datos.monto, Number(producto.precio), 'sin costo de envío');
    await admin.put('/api/ventas/delivery/config', { activo: true, costo: '8.50', gratis_desde: '1000' });
  });

  it('contraentrega: sin pasarela, el pago queda Pendiente y al entregar se cobra en la caja de ese día', async () => {
    const antes = (await admin.get('/api/caja')).datos.actual;
    const r = await pedir({ entrega: 'Delivery', envio, contraentrega: true });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal(r.datos.contraentrega, true);
    let v = await ventaDe(r.datos.comprobante);
    assert.deepEqual([v.estado_pago, v.contraentrega, v.entrega], ['Pendiente', 1, 'Por enviar']);
    const medio = (c, m) => c.porMedio.find(x => x.medio === m).total;
    assert.equal(medio((await admin.get('/api/caja')).datos.actual, 'Efectivo'), medio(antes, 'Efectivo'), 'todavía no entra a la caja');

    await admin.post(`/api/ventas/${v.id}/enviar`, { repartidor: 'Ana' });
    const sinMetodo = await admin.post(`/api/ventas/${v.id}/entregar`, {});
    assert.equal(sinMetodo.status, 400);
    assert.match(sinMetodo.datos.error, /cómo pagó/);
    assert.equal((await admin.post(`/api/ventas/${v.id}/entregar`, { metodo_pago: 'Efectivo' })).status, 200);
    v = await ventaDe(r.datos.comprobante);
    assert.deepEqual([v.estado_pago, v.metodo_pago, v.canal, v.entrega], ['Pagado', 'Efectivo', 'Presencial', 'Entregado']);
    const despues = (await admin.get('/api/caja')).datos.actual;
    assert.equal(+(medio(despues, 'Efectivo') - medio(antes, 'Efectivo')).toFixed(2), Number(v.monto), 'entra al efectivo del día');
  });

  it('contraentrega en partes: una parte en efectivo y otra por Yape (deben sumar el total)', async () => {
    const r = await pedir({ entrega: 'Delivery', envio, contraentrega: true });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    let v = await ventaDe(r.datos.comprobante);
    await admin.post(`/api/ventas/${v.id}/enviar`, { repartidor: 'Ana' });
    const total = Number(v.monto);
    const op = String(Math.floor(1e7 + Math.random() * 9e7));
    const mal = await admin.post(`/api/ventas/${v.id}/entregar`, { metodo_pago: 'Mixto', partes: [{ metodo_pago: 'Efectivo', monto: 1 }, { metodo_pago: 'Yape', monto: 1, operacion: op }] });
    assert.equal(mal.status, 400, 'no suma el total');
    // Al recibir: efectivo, Yape, Plin o tarjeta (POS del repartidor); transferencia no
    const transferencia = await admin.post(`/api/ventas/${v.id}/entregar`, { metodo_pago: 'Mixto', partes: [{ metodo_pago: 'Efectivo', monto: 1 }, { metodo_pago: 'Transferencia', monto: +(total - 1).toFixed(2), operacion: 'ABC123456' }] });
    assert.equal(transferencia.status, 400, 'al recibir no hay transferencia');
    const ok = await admin.post(`/api/ventas/${v.id}/entregar`, { metodo_pago: 'Mixto', partes: [{ metodo_pago: 'Efectivo', monto: 5 }, { metodo_pago: 'Yape', monto: +(total - 5).toFixed(2), operacion: op }] });
    assert.equal(ok.status, 200, JSON.stringify(ok.datos));
    v = await ventaDe(r.datos.comprobante);
    assert.deepEqual([v.estado_pago, v.metodo_pago, v.entrega], ['Pagado', 'Mixto', 'Entregado']);
    const [partes] = await ctx.pool.query('SELECT metodo_pago, monto FROM pagos_partes WHERE pago_id = ? ORDER BY metodo_pago', [v.pago_id]);
    assert.deepEqual(partes.map(x => x.metodo_pago), ['Efectivo', 'Yape']);
  });

  it('valida la dirección y el celular; con el delivery apagado no se puede pedir', async () => {
    let r = await pedir({ entrega: 'Delivery', envio: { ...envio, direccion: 'Av' }, contraentrega: true });
    assert.equal(r.status, 400);
    r = await pedir({ entrega: 'Delivery', envio: { ...envio, celular: '12345' }, contraentrega: true });
    assert.equal(r.status, 400);
    await admin.put('/api/ventas/delivery/config', { activo: false, costo: '8.50', gratis_desde: '' });
    r = await pedir({ entrega: 'Delivery', envio, contraentrega: true });
    assert.equal(r.status, 400);
    assert.match(r.datos.error, /no hacemos delivery/);
    await admin.put('/api/ventas/delivery/config', { activo: true, costo: '8.50', gratis_desde: '1000' });
  });

  it('Mi cuenta: la clienta ve su pedido y los pasos del seguimiento', async () => {
    const c = await ctx.crearClienta({ conMembresia: true });
    const cuenta = ctx.cliente();
    assert.equal((await ctx.entrarMiCuenta(cuenta, c.dni)).status, 200);
    const correo = `seguimiento${c.dni}@gmail.com`;
    await ctx.pool.query('UPDATE clientes SET correo = ?, telefono = ? WHERE id = ?', [correo, '987111222', c.id]);
    const r = await web.post('/api/publico/pedido', {
      documento: c.dni, telefono: '987111222', correo, verificacion: await verificar(correo),
      carrito: [{ id: producto.id, cantidad: 1 }], entrega: 'Delivery', envio, contraentrega: true, clave: crypto.randomUUID()
    });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const [ped] = (await cuenta.get('/api/publico/mi-cuenta/pedidos')).datos;
    assert.deepEqual([ped.entrega, ped.tipo_entrega, ped.pasos], ['Por enviar', 'Delivery', ['Por enviar', 'En camino', 'Entregado']]);
    assert.equal(ped.contraentrega, true);
    await admin.post(`/api/ventas/${ped.id}/enviar`, { repartidor: 'Luis' });
    const [luego] = (await cuenta.get('/api/publico/mi-cuenta/pedidos')).datos;
    assert.deepEqual([luego.entrega, luego.repartidor], ['En camino', 'Luis']);
  });

  it('Mi cuenta: cancela su pedido por pagar al recibir mientras se prepara (vuelve el stock); listo, pagado o ajeno no', async () => {
    const c = await ctx.crearClienta({ conMembresia: true });
    const cuenta = ctx.cliente();
    assert.equal((await ctx.entrarMiCuenta(cuenta, c.dni)).status, 200);
    const correo = `cancela${c.dni}@gmail.com`;
    await ctx.pool.query('UPDATE clientes SET correo = ?, telefono = ? WHERE id = ?', [correo, '987333444', c.id]);
    const verificacion = await verificar(correo);
    const pedirComo = async (extra = {}) => {
      const r = await web.post('/api/publico/pedido', { documento: c.dni, telefono: '987333444', correo, verificacion,
        carrito: [{ id: producto.id, cantidad: 2 }], entrega: 'Delivery', envio, contraentrega: true, clave: crypto.randomUUID(), ...extra });
      assert.equal(r.status, 200, JSON.stringify(r.datos));
      return (await ventaDe(r.datos.comprobante)).id;
    };
    const stock = async () => (await ctx.pool.query('SELECT stock FROM productos WHERE id = ?', [producto.id]))[0][0].stock;

    const id = await pedirComo();
    const antes = await stock();
    assert.equal((await cuenta.get('/api/publico/mi-cuenta/pedidos')).datos.find(p => p.id === id).cancelable, true);
    // Otra clienta no puede cancelarlo
    const otra = ctx.cliente();
    await ctx.entrarMiCuenta(otra, (await ctx.crearClienta({ conMembresia: true })).dni);
    assert.equal((await otra.post(`/api/publico/mi-cuenta/pedidos/${id}/cancelar`)).status, 404);
    const r = await cuenta.post(`/api/publico/mi-cuenta/pedidos/${id}/cancelar`);
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal(await stock(), antes + 2, 'el stock volvió a la tienda');
    const [[pago]] = await ctx.pool.query('SELECT p.estado, p.anulado_motivo FROM ventas v JOIN pagos p ON p.id = v.pago_id WHERE v.id = ?', [id]);
    assert.deepEqual([pago.estado, pago.anulado_motivo], ['Cancelado', 'Cancelado por la clienta desde Mi cuenta']);
    assert.ok(!(await cuenta.get('/api/publico/mi-cuenta/pedidos')).datos.some(p => p.id === id), 'ya no aparece en sus pedidos');
    assert.equal((await cuenta.post(`/api/publico/mi-cuenta/pedidos/${id}/cancelar`)).status, 409);

    // Ya listo (o en camino): no se cancela desde Mi cuenta
    const listo = await pedirComo();
    await ctx.pool.query('UPDATE ventas SET listo_en = NOW() WHERE id = ?', [listo]);
    assert.equal((await cuenta.get('/api/publico/mi-cuenta/pedidos')).datos.find(p => p.id === listo).cancelable, false);
    const no = await cuenta.post(`/api/publico/mi-cuenta/pedidos/${listo}/cancelar`);
    assert.equal(no.status, 409);
    assert.match(no.datos.error, /comunícate con el gimnasio/);
  });
});

describe('Delivery: abuso de la contraentrega', () => {
  it('máximo 2 pedidos por pagar al recibir por persona (DNI, correo o celular de entrega): no se vacía el stock con pedidos falsos', async () => {
    const antes = process.env.WEB_MAX_CONTRAENTREGA;
    process.env.WEB_MAX_CONTRAENTREGA = '2';
    try {
      const correo = correoNuevo();
      const dni = String(78400000 + Math.floor(Math.random() * 99999));
      const cel = '9' + String(Math.floor(10000000 + Math.random() * 89999999));
      const permiso = await verificar(correo); // el correo se verifica una vez (hay espera entre códigos)
      const datos = async (extra = {}) => ({
        documento: dni, nombres: 'Compradora', apellidos: 'Abuso Paz', nombre: 'Compradora Abuso Paz', telefono: '923456789', correo,
        verificacion: permiso, carrito: [{ id: producto.id, cantidad: 1 }], clave: crypto.randomUUID(),
        entrega: 'Delivery', envio: { ...envio, celular: cel }, contraentrega: true, ...extra
      });
      for (let i = 0; i < 2; i++) { const r = await web.post('/api/publico/pedido', await datos()); assert.equal(r.status, 200, JSON.stringify(r.datos)); }
      const tercero = await web.post('/api/publico/pedido', await datos());
      assert.equal(tercero.status, 409);
      assert.match(tercero.datos.error, /por pagar al recibir/);
      // Con otro correo pero el mismo celular de entrega, tampoco
      const otroCorreo = correoNuevo();
      const mismoCelular = await web.post('/api/publico/pedido', { ...(await datos()), documento: String(78500000 + Math.floor(Math.random() * 99999)), correo: otroCorreo, verificacion: await verificar(otroCorreo) });
      assert.equal(mismoCelular.status, 409);
      // Con un alias del mismo correo (ana+2@gmail.com o sin los puntos), otro DNI y otro celular, tampoco: llega al mismo buzón
      for (const alias of [correo.replace('@', '+2@'), correo.replace(/\./g, '').replace('gmailcom', 'gmail.com')]) {
        const r = await web.post('/api/publico/pedido', { ...(await datos()), documento: String(78600000 + Math.floor(Math.random() * 99999)), correo: alias, verificacion: await verificar(alias),
          envio: { ...envio, celular: '9' + String(Math.floor(10000000 + Math.random() * 89999999)) } });
        assert.equal(r.status, 409, `alias ${alias}`);
      }
      // Pagando ahora con tarjeta sí puede
      const conTarjeta = await web.post('/api/publico/pedido', await datos({ contraentrega: false, token: await tokenTarjeta() }));
      assert.equal(conTarjeta.status, 200, JSON.stringify(conTarjeta.datos));
    } finally { process.env.WEB_MAX_CONTRAENTREGA = antes; }
  });
});

describe('Delivery: doble clic en "Confirmar pedido"', () => {
  it('el mismo pedido por pagar al recibir enviado dos veces (a la vez o seguido) se registra una sola vez', async () => {
    const correo = correoNuevo();
    const dni = String(78600000 + Math.floor(Math.random() * 99999));
    const permiso = await verificar(correo);
    const cuerpo = {
      documento: dni, nombres: 'Compradora', apellidos: 'Doble Clic', nombre: 'Compradora Doble Clic', telefono: '923456789', correo,
      verificacion: permiso, carrito: [{ id: producto.id, cantidad: 1 }], clave: crypto.randomUUID(),
      entrega: 'Delivery', envio: { ...envio, celular: '9' + dni.slice(0, 8) }, contraentrega: true
    };
    const [a, b] = await Promise.all([web.post('/api/publico/pedido', cuerpo), web.post('/api/publico/pedido', cuerpo)]);
    const c = await web.post('/api/publico/pedido', cuerpo);
    for (const r of [a, b, c]) assert.ok([200, 409].includes(r.status), JSON.stringify(r.datos));
    const [[{ n }]] = await ctx.pool.query('SELECT COUNT(*) AS n FROM ventas v JOIN clientes cl ON cl.id = v.cliente_id WHERE cl.documento = ?', [dni]);
    assert.equal(n, 1, 'un solo pedido');
    const ok = [a, b, c].filter(r => r.status === 200);
    assert.ok(ok.length >= 1 && ok.every(r => r.datos.comprobante === ok[0].datos.comprobante), 'los reenvíos devuelven el mismo pedido');
  });
});

// Tiempo real: un pedido hecho desde la página web aparece en Delivery del panel sin recargar (el panel escucha "pedidos")
describe('Delivery: tiempo real y compra con la sesión abierta', () => {
  const { io: conectar } = require('socket.io-client');
  const escuchar = () => new Promise((ok, mal) => {
    const s = conectar(`${ctx.base}/web`, { transports: ['websocket'], forceNew: true });
    s.on('connect', () => ok(s));
    s.on('connect_error', mal);
  });
  const esperarArea = (s, area) => new Promise((ok, mal) => {
    const t = setTimeout(() => mal(new Error(`no llegó el aviso "${area}"`)), 5000);
    s.on('actualizado', (d) => { if (d && d.areas && d.areas.includes(area)) { clearTimeout(t); ok(d.areas); } });
  });

  it('una compra con delivery en la web avisa "pedidos" (Delivery se actualiza solo)', async () => {
    const s = await escuchar();
    try {
      const aviso = esperarArea(s, 'pedidos');
      const r = await pedir({ entrega: 'Delivery', envio: { ...envio, lat: -12.1, lng: -77.03 }, contraentrega: true });
      assert.equal(r.status, 200, JSON.stringify(r.datos));
      assert.ok((await aviso).includes('pedidos'));
    } finally { s.close(); }
  });

  it('con la sesión de Mi cuenta abierta en la web compra sin DNI ni código del correo, y también avisa "pedidos"', async () => {
    const c = await ctx.crearClienta({ conMembresia: true });
    const cuenta = ctx.cliente();
    assert.equal((await ctx.entrarMiCuenta(cuenta, c.dni)).status, 200);
    const cuerpo = { cliente_id: c.id, carrito: [{ id: producto.id, cantidad: 1 }], entrega: 'Delivery', envio: { ...envio, lat: -12.1, lng: -77.03 }, contraentrega: true };
    const q = await cuenta.post('/api/publico/mi-cuenta/tienda/cotizar', cuerpo);
    assert.equal(q.status, 200, JSON.stringify(q.datos));
    const s = await escuchar();
    try {
      const aviso = esperarArea(s, 'pedidos');
      const r = await cuenta.post('/api/publico/mi-cuenta/tienda/pedido', { ...cuerpo, clave: crypto.randomUUID() });
      assert.equal(r.status, 200, JSON.stringify(r.datos));
      await aviso;
      const v = await ventaDe(r.datos.comprobante);
      assert.equal(v.cliente_id, c.id, 'a nombre de la cuenta con sesión');
      assert.equal(v.tipo_entrega, 'Delivery');
    } finally { s.close(); }
    assert.equal((await ctx.cliente().post('/api/publico/mi-cuenta/tienda/pedido', { ...cuerpo, clave: crypto.randomUUID() })).status, 401, 'sin sesión no');
  });

  it('vuelto: la clienta dice con cuánto paga en efectivo; el panel y el repartidor ven el vuelto que deben llevar', async () => {
    // Un pedido sin "paga con" da el total (mismo producto y distrito para todos)
    const base = await pedir({ entrega: 'Delivery', envio, contraentrega: true });
    assert.equal(base.status, 200, JSON.stringify(base.datos));
    const total = base.datos.monto;
    assert.equal((await ventaDe(base.datos.comprobante)).paga_con, null, 'sin decir nada = exacto');

    const poco = await pedir({ entrega: 'Delivery', envio, contraentrega: true, paga_con: total - 1 });
    assert.equal(poco.status, 400);
    assert.match(poco.datos.error, /no alcanza/);
    const mucho = await pedir({ entrega: 'Delivery', envio, contraentrega: true, paga_con: total + 250 });
    assert.equal(mucho.status, 400);
    assert.match(mucho.datos.error, /máximo S\/ 200 de vuelto/);
    assert.equal((await pedir({ entrega: 'Delivery', envio, contraentrega: true, paga_con: 'abc' })).status, 400);
    const exacto = await pedir({ entrega: 'Delivery', envio, contraentrega: true, paga_con: total });
    assert.equal((await ventaDe(exacto.datos.comprobante)).paga_con, null, 'igual al total = exacto');
    // Pagado en línea: el "paga con" no se guarda
    const enLinea = await pedir({ entrega: 'Delivery', envio, token: await tokenTarjeta(), paga_con: total + 50 });
    assert.equal(enLinea.status, 200, JSON.stringify(enLinea.datos));
    assert.equal((await ventaDe(enLinea.datos.comprobante)).paga_con, null);

    const con = Math.ceil(total / 100) * 100 === total ? total + 100 : Math.ceil(total / 100) * 100;
    const r = await pedir({ entrega: 'Delivery', envio, contraentrega: true, paga_con: con });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const v = await ventaDe(r.datos.comprobante);
    assert.equal(Number(v.paga_con), con);
    const p = (await admin.get('/api/delivery/pedidos')).datos.find(x => x.id === v.id);
    assert.deepEqual([p.paga_con, p.vuelto], [con, Math.round((con - total) * 100) / 100]);
    const vBase = await ventaDe(base.datos.comprobante);
    const sinVuelto = (await admin.get('/api/delivery/pedidos')).datos.find(x => x.id === vBase.id);
    assert.deepEqual([sinVuelto.paga_con, sinVuelto.vuelto], [null, null], 'paga exacto: sin vuelto');
  });

  it('demora: cada pedido entregado dice cuánto tardó en total y por tramos (preparar, esperar al repartidor, camino)', async () => {
    const r = await pedir({ entrega: 'Delivery', envio, contraentrega: true });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const v = await ventaDe(r.datos.comprobante);
    const buscar = async () => (await admin.get('/api/delivery/pedidos')).datos.find(x => x.id === v.id);
    assert.equal((await buscar()).demora, null, 'sin entregar todavía no hay demora');
    await ctx.pool.query(`UPDATE ventas SET fecha_venta = NOW() - INTERVAL 75 MINUTE, listo_en = NOW() - INTERVAL 55 MINUTE,
      enviado_en = NOW() - INTERVAL 40 MINUTE, entregado_en = NOW(), entrega = 'Entregado' WHERE id = ?`, [v.id]);
    assert.deepEqual((await buscar()).demora, { total: 75, preparar: 20, recoger: 15, camino: 40 });
    // Enviado con otra persona (sin "listo"): solo los tramos que se conocen
    await ctx.pool.query('UPDATE ventas SET listo_en = NULL WHERE id = ?', [v.id]);
    assert.deepEqual((await buscar()).demora, { total: 75, preparar: null, recoger: null, camino: 40 });
  });
});
