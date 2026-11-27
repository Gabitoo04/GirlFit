// =============================================
// GIRL FIT - Página web pública: planes, tienda y pagos en línea
// =============================================
// Sin login. Todo lo que se cobra pasa por pagoOnlineService (cobro primero, registro después,
// reembolso automático si el registro falla, sin cobros dobles).
// - Inscripción: clienta nueva; su rostro/huella y la autorización biométrica se registran en recepción.
// - Renovación: la socia se identifica con DNI + celular o correo registrados (no se revelan datos ajenos).
// - Tienda: el pedido queda "Por recoger" en recepción.
const { pool } = require('../config/db');
const { Op } = require('sequelize');
const { Cliente, Membresia } = require('../models');
const { AppError } = require('../utils/errores');
const validar = require('../utils/validar');
const { precioVigente, conPrecioVigente } = require('../utils/constantes');
const { cobrarYRegistrar, correoGenerico, intentoAprobado, intentoPendiente } = require('./pagoOnlineService');
const inscripcionService = require('./inscripcionService');
const renovacionService = require('./renovacionService');
const ventaService = require('./ventaService');
const verificacion = require('./verificacionCorreoService');
const correos = require('./correosService');

// ---------- Catálogo público ----------
// precio = lo que se cobra hoy; precio_normal y oferta_hasta solo si hay oferta vigente
function publicarPrecio(item) {
  const c = conPrecioVigente(item);
  const hasta = require('../utils/constantes').fechaHoraLocal(c.oferta_hasta); // 'AAAA-MM-DD HH:MM'
  const { precio_oferta, oferta_hasta, precio_vigente, en_oferta, ...resto } = c;
  return { ...resto, precio: precio_vigente, ...(en_oferta ? { precio_normal: Number(item.precio), oferta_hasta: hasta || null } : {}) };
}
// Solo las que el panel deja vender en la web (en_web): las promociones "solo en el local" no se publican.
// La destacada: la que el panel marcó como recomendada; si no hay, "la más elegida" (la que más socias tienen
// vigente, sin publicar cuántas son).
async function planes() {
  const [filas] = await pool.query(
    "SELECT id, nombre, precio, precio_oferta, oferta_hasta, duracion_dias, beneficios, recomendada FROM membresias WHERE estado = 'Activo' AND en_web = 1 ORDER BY duracion_dias, precio");
  if (filas.some(f => f.recomendada)) return filas.map(({ recomendada, ...f }) => ({ ...publicarPrecio(f), ...(recomendada ? { recomendada: true } : {}) }));
  const [conteo] = await pool.query(
    "SELECT tipo, COUNT(DISTINCT cliente_id) AS n FROM clientes_membresias WHERE estado = 'Activa' AND fecha_vencimiento >= CURDATE() GROUP BY tipo");
  const porNombre = new Map(conteo.map(c => [String(c.tipo).toLowerCase(), Number(c.n)]));
  const maximo = Math.max(0, ...filas.map(f => porNombre.get(String(f.nombre).toLowerCase()) || 0));
  return filas.map(({ recomendada, ...f }) => ({ ...publicarPrecio(f), ...(maximo > 0 && (porNombre.get(String(f.nombre).toLowerCase()) || 0) === maximo ? { mas_elegida: true } : {}) }));
}

// base: dirección del servidor para las fotos ('' = misma página; la app del celular necesita la completa)
async function productos({ base = '' } = {}) {
  const fotos = require('./fotosPublicasService');
  const [filas] = await pool.query(
    `SELECT id, nombre, categoria, presentacion, precio, precio_oferta, oferta_hasta, descuento_socias, descripcion, stock, ${fotos.COLUMNAS_PRODUCTO}
     FROM productos WHERE estado = 'Activo' AND stock > 0 ORDER BY categoria, nombre`);
  return filas.map(p => {
    const imagenes = fotos.urlsProducto(base, p); // direcciones con caché larga, no las fotos en base64
    const { precio, precio_normal, oferta_hasta } = publicarPrecio(p);
    return {
      id: p.id, nombre: p.nombre, categoria: p.categoria, presentacion: p.presentacion, descripcion: p.descripcion,
      precio, ...(precio_normal ? { precio_normal, oferta_hasta } : {}),
      descuento_socias: Number(p.descuento_socias) || 0, // % para socias con membresía vigente (se aplica al pagar)
      imagen: imagenes[0] || null, imagenes,
      stock: Math.min(Number(p.stock), 20) // no se publica el inventario exacto
    };
  });
}

// ---------- Identificación de una socia existente ----------
// Coincide si el DNI existe y el celular o el correo son los registrados. El mensaje de error es el
// mismo en todos los casos, para no revelar si un DNI es socia o no.
const NO_COINCIDE = 'Los datos no coinciden con una socia registrada. Revisa tu DNI y el celular o correo que diste en el gimnasio.';

// contacto: celular o correo en un solo campo; también acepta telefono / correo por separado
async function identificarSocia({ documento, contacto, telefono, correo }) {
  const dni = validar.dni(documento);
  const candidatos = [contacto, telefono, correo].map(x => validar.texto(x).toLowerCase()).filter(Boolean);
  if (!candidatos.length) throw new AppError('Escribe tu celular o tu correo registrado.');
  const cliente = await Cliente.findOne({ where: { documento: dni, estado: 'Activo' } });
  if (!cliente) throw new AppError(NO_COINCIDE, 404);
  const coincide = candidatos.some(c => {
    const cel = c.replace(/[\s-]/g, '').replace(/^\+?51(?=9\d{8}$)/, '');
    return (cliente.telefono && cliente.telefono === cel) || (cliente.correo && cliente.correo.toLowerCase() === c);
  });
  if (!coincide) throw new AppError(NO_COINCIDE, 404);
  return cliente;
}

// Nombre abreviado para confirmar sin exponer el nombre completo ("Valeria Q.")
const nombreCorto = (n) => { const p = String(n || '').trim().split(/\s+/); return p.length > 1 ? `${p[0]} ${p[1][0]}.` : p[0]; };

async function consultarSocia(datos) {
  const c = await identificarSocia(datos);
  const [[vigente]] = await pool.query(
    `SELECT tipo, DATE_FORMAT(fecha_vencimiento, '%Y-%m-%d') AS vence FROM clientes_membresias
     WHERE cliente_id = ? AND estado = 'Activa' AND fecha_vencimiento >= CURDATE() ORDER BY fecha_vencimiento DESC LIMIT 1`, [c.id]);
  return { nombre: nombreCorto(c.nombre), membresia: vigente || null };
}

async function planActivo(planId) {
  const id = Number(planId);
  // Sin plan, o con un objeto o una lista en su lugar, no se consulta la base (antes se caía con un error 500)
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) throw new AppError('Elige una membresía.');
  const plan = await Membresia.findOne({ where: { id, estado: 'Activo', en_web: true } }); // las "solo en el local" no se venden en línea
  if (!plan) throw new AppError('La membresía elegida ya no está disponible. Recarga la página.');
  return plan;
}

const notificaciones = require('./notificacionesService');

// ---------- Registro de cada compra ----------
// Se ejecuta al aprobarse el cobro: en el momento, o más tarde si el pago quedó en revisión
// (pagosPendientesService). Por eso reciben solo datos guardables en la BD, nunca objetos de la petición.
const REGISTRAR = {
  async inscripcion({ datos, fecha_nacimiento, plan_nombre, ip, codigo_amiga }, metodo) {
    const cambio = await revisarEliminada(datos.documento, datos.correo, datos.telefono); // si falla tras cobrar, se reembolsa solo
    const res = await inscripcionService.procesarInscripcionCompleta(
      { ...datos, fecha_nacimiento, membresia_tipo: plan_nombre, metodo_pago: metodo, codigo_amiga }, null, { canal: 'En línea', ip });
    await verificacion.marcarCliente(res.cliente.id, datos.correo);
    await correoCambiado(cambio, datos.documento, datos.correo);
    await notificaciones.ventaWeb('inscripcion', res.pago && res.pago.id, plan_nombre); // campana del panel
    return res;
  },
  async renovacion({ cliente_id, plan_id }, metodo) {
    const r = await renovacionService.renovar({ cliente_id, plan_id, metodo_pago: metodo }, null, { canal: 'En línea' });
    await notificaciones.ventaWeb('renovacion', r && r.pago && r.pago.id, r && r.plan && r.plan.nombre);
    return r;
  },
  async pedido({ cliente_id, datos_nueva, carrito, correo, envio = null }, metodo) {
    const cambio = cliente_id ? null : await revisarEliminada(datos_nueva.documento, datos_nueva.correo, datos_nueva.telefono); // tras cobrar: se reembolsa solo
    const id = cliente_id || (await require('./clienteService').crearCliente(datos_nueva, null)).id;
    const v = await ventaService.procesarVenta(id, carrito, metodo, null, null, { canal: 'En línea', entrega: envio ? 'Por enviar' : 'Por recoger', envio });
    await verificacion.marcarCliente(id, correo);
    if (!cliente_id) await correoCambiado(cambio, datos_nueva.documento, datos_nueva.correo);
    await notificaciones.ventaWeb('pedido', v.pagoId, `${carrito.reduce((n, i) => n + Number(i.cantidad || 0), 0)} producto(s)${envio ? (envio.contraentrega ? ` · delivery, paga al recibir${envio.paga_con ? ` con S/ ${Number(envio.paga_con).toFixed(2)}` : ''}` : ' · delivery') : ''}`);
    return { pago: { id: v.pagoId, cliente_id: id }, venta: v };
  }
};

// Correo de confirmación tras registrar (la bienvenida de la inscripción la envía inscripcionService)
const CONFIRMAR = {
  inscripcion: () => {},
  renovacion: (pagoId) => correos.renovacion(pagoId),
  pedido: (pagoId, d) => correos.pedidoWeb(pagoId, d.correo, d.envio)
};

// Precio que se cobraría HOY: un pago que estuvo en revisión no se registra si el precio cambió
const COTIZAR = {
  inscripcion: async (d) => precioVigente(await planActivo(d.plan_id)),
  renovacion: async (d) => precioVigente(await planActivo(d.plan_id)),
  pedido: async (d) => (Math.round((await require('../repositories/ventaRepository').calcularTotal(d.carrito, d.cliente_id)) * 100) + Math.round(((d.envio && d.envio.costo) || 0) * 100)) / 100
};

// Clienta dada de baja que vuelve por la web: se reactiva sola si demuestra que es ella:
//   - mismo DNI y mismo correo que tenía (el correo ya está verificado con el código), o
//   - mismo DNI y mismo celular que tenía, con un correo nuevo (verificado): su correo se cambia por el nuevo y se
//     avisa al anterior por si no fue ella.
// Si no, va a recepción con su DNI (el DNI no es secreto: con solo el DNI, otra persona vería su historial).
// Devuelve { correoAnterior, nombre } si se cambiará el correo; null si no hay nada especial que hacer.
const A_RECEPCION = 'Tus datos tienen un registro anterior en el gimnasio. Acércate a recepción con tu DNI para reactivarlo.';
async function revisarEliminada(documento, correo, telefono) {
  const criterios = [documento && { documento }, correo && { correo }].filter(Boolean);
  if (!criterios.length) return null;
  const eliminadas = await Cliente.findAll({ where: { [Op.or]: criterios, estado: 'Eliminado' } });
  if (!eliminadas.length) return null;
  const e = eliminadas[0];
  if (eliminadas.length !== 1 || e.documento !== documento) throw new AppError(A_RECEPCION, 409);
  if (e.correo && correo && e.correo.toLowerCase() === String(correo).toLowerCase()) return null; // mismo correo
  if (!e.telefono || !telefono || e.telefono !== telefono) throw new AppError(A_RECEPCION, 409);
  // Correo nuevo con el mismo celular: el correo nuevo no puede ser de otra clienta
  if (await Cliente.findOne({ where: { correo, id: { [Op.ne]: e.id } } })) throw new AppError(A_RECEPCION, 409);
  return { correoAnterior: e.correo, nombre: e.nombre };
}

// Después de reactivarla con un correo nuevo: cierra las sesiones guardadas de Mi cuenta y avisa al correo anterior
async function correoCambiado(cambio, documento, correoNuevo) {
  if (!cambio) return;
  await pool.query('DELETE FROM mi_cuenta_dispositivos WHERE documento = ?', [documento]);
  if (cambio.correoAnterior) {
    require('./emailService').enviarAvisoCambioCorreo(cambio.correoAnterior, cambio.nombre, require('./miCuentaService').enmascarar(correoNuevo))
      .catch(e => console.error('[web] aviso de cambio de correo:', e.message));
  }
}

// Los nombres (y la fecha de nacimiento, si RENIEC la da) deben ser los del DNI: en recepción se ve el DNI físico,
// en la web no. Se compara el primer nombre escrito con los nombres oficiales y el primer apellido con el paterno
// (sin importar tildes ni mayúsculas; no hace falta escribir el segundo nombre). Nunca se muestra el nombre oficial.
// Si RENIEC no responde (sin cuota o caído) no se bloquea la venta: el nombre lo revisa recepción.
const palabras = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z ]/g, ' ').split(/\s+/).filter(Boolean);
async function coincideConDni(datos, fechaNacimiento = null) {
  let oficial;
  try { oficial = await require('./consultaDniService').consultar(datos.documento); }
  catch (e) {
    if (e.status === 404) throw new AppError('Ese DNI no figura en RENIEC. Revisa el número.');
    return; // sin servicio de consulta: no se puede comprobar
  }
  const [primerNombre] = palabras(datos.nombres || datos.nombre);
  const [primerApellido] = palabras(datos.apellidos || '');
  const nombresOk = primerNombre && palabras(oficial.nombres).includes(primerNombre);
  const apellidoOk = primerApellido && primerApellido === palabras(oficial.apellido_paterno)[0];
  if (!nombresOk || !apellidoOk) throw new AppError('Tus nombres no coinciden con tu DNI. Escríbelos tal como figuran en tu DNI.');
  if (fechaNacimiento && oficial.fecha_nacimiento && oficial.fecha_nacimiento !== fechaNacimiento) {
    throw new AppError('Tu fecha de nacimiento no coincide con tu DNI.');
  }
}

// ---------- Inscripción web (clienta nueva) ----------
// Reenvío del mismo intento: si ya se pagó se devuelve el resultado sin validar ni cobrar de nuevo;
// si quedó en revisión se repite el aviso.
async function yaPagado(clave) {
  await intentoPendiente(clave);
  const tx = await intentoAprobado(clave);
  return tx ? { ...(await resumenPago(tx.pago_id)), referencia: tx.referencia, repetido: true } : null;
}

// Todo lo que se revisa antes de cobrar (datos, edad, correo verificado, nombres y fecha con RENIEC, que no sea
// socia). La web lo pide ANTES de mostrar el formulario de la tarjeta: si algo no cuadra, no escribe su tarjeta en vano.
async function revisarInscripcion(data) {
  const plan = await planActivo(data.plan_id);
  const datos = validar.datosClienta(data);
  if (!datos.telefono) throw new AppError('El celular es obligatorio.');
  if (!datos.correo) throw new AppError('El correo es obligatorio (ahí te enviamos la confirmación).');
  if (data.acepta_terminos !== true && data.acepta_terminos !== 'true') throw new AppError('Debes aceptar los términos y condiciones.');
  const { fecha, edad } = require('./consentimientoService').validarNacimiento(data.fecha_nacimiento);
  if (edad < require('./consentimientoService').MAYORIA_EDAD) throw new AppError('Las menores de edad se inscriben en la sede, junto a su madre, padre o tutor.');
  await verificacion.exigirToken(datos.correo, data.verificacion);
  await coincideConDni(datos, fecha);
  // Recién con el correo verificado se dice si el DNI ya es socia: antes, cualquiera podía averiguarlo probando DNIs
  const activa = await Cliente.findOne({ where: { documento: datos.documento, estado: 'Activo' } });
  if (activa) throw new AppError('Ese DNI ya está registrado como socia. Usa la opción "Ya soy socia, renovar".');
  await revisarEliminada(datos.documento, datos.correo, datos.telefono);
  // "Trae a tu amiga": el código se revisa ANTES de cobrar (un código malo no debe dejar un cobro sin inscripción)
  const amiga = await require('./referidosService').validarParaInscripcion(data.codigo_amiga, datos.documento);
  return { plan, datos, fecha, codigo_amiga: amiga ? amiga.codigo : null };
}

// Antes de pedir la tarjeta: precio final (con el descuento de invitada si vino con su pase)
async function precioInscripcion(data) {
  const { plan, datos } = await revisarInscripcion(data);
  const r = await require('./pasesService').precioConOferta(precioVigente(plan), datos.documento);
  return { ok: true, precio: r.precio, descuento_invitada: r.oferta ? r.oferta.descuento : 0 };
}

async function inscribir(data, ip) {
  const previo = await yaPagado(data.clave);
  if (previo) return previo;
  const { plan, datos, fecha, codigo_amiga } = await revisarInscripcion(data);
  const compra = { datos, fecha_nacimiento: fecha, plan_id: plan.id, plan_nombre: plan.nombre, ip, codigo_amiga };
  const r = await cobrarYRegistrar(
    { clave: data.clave, token: data.token, pago: data.pago, email: datos.correo, monto: (await require('./pasesService').precioConOferta(precioVigente(plan), datos.documento)).precio, concepto: `Inscripción web - ${plan.nombre} (${datos.nombre})`,
      pendiente: { tipo: 'inscripcion', datos: compra } },
    (metodo) => REGISTRAR.inscripcion(compra, metodo));
  return { ...(await resumenPago(r.transaccion.pago_id)), referencia: r.transaccion.referencia, repetido: r.repetido };
}

// ---------- Renovación web (socia existente) ----------
async function renovar(data) {
  const previo = await yaPagado(data.clave);
  if (previo) return previo;
  return renovarCliente(await identificarSocia(data), data);
}

// Desde Mi cuenta (web o app): la socia ya entró con su sesión, no hace falta pedirle DNI y celular otra vez
async function renovarCuenta(clienteId, data) {
  const previo = await yaPagado(data.clave);
  if (previo) return previo;
  const cliente = await Cliente.findOne({ where: { id: clienteId, estado: 'Activo' } });
  if (!cliente) throw new AppError(NO_COINCIDE, 404);
  return renovarCliente(cliente, data);
}

async function renovarCliente(cliente, data) {
  const plan = await planActivo(data.plan_id);
  const compra = { cliente_id: cliente.id, plan_id: plan.id };
  const r = await cobrarYRegistrar(
    { clave: data.clave, token: data.token, pago: data.pago, email: cliente.correo || correoGenerico(cliente.id), monto: precioVigente(plan), concepto: `Renovación web - ${plan.nombre} (${cliente.nombre})`, cliente_id: cliente.id,
      pendiente: { tipo: 'renovacion', datos: compra } },
    (metodo) => REGISTRAR.renovacion(compra, metodo));
  const resumen = { ...(await resumenPago(r.transaccion.pago_id)), referencia: r.transaccion.referencia, repetido: r.repetido };
  if (!r.repetido) CONFIRMAR.renovacion(r.transaccion.pago_id, compra);
  return resumen;
}

// ---------- Tienda web ----------
// Socia: se identifica con su DNI y el correo que dio en el gimnasio (el correo ya se verificó con el código; el
// celular no se puede verificar, así que no basta: con el DNI y el celular de una socia cualquiera compraba a su
// nombre, con su precio de socia y gastando su cupo de contraentrega). Visitante nueva: se registra como clienta.
const OTRO_CORREO = 'Ese DNI ya está registrado en el gimnasio con otro correo. Usa el correo que diste en el gimnasio o pide en recepción que lo actualicen.';
async function clienteParaCompra(data) {
  const dni = validar.dni(data.documento);
  const existente = await Cliente.findOne({ where: { documento: dni } });
  if (existente && existente.estado !== 'Eliminado') {
    if (existente.estado !== 'Activo') throw new AppError(NO_COINCIDE, 404);
    const correo = validar.correo(data.correo);
    if (!existente.correo || existente.correo.toLowerCase() !== correo) throw new AppError(OTRO_CORREO, 409);
    return existente;
  }
  const datos = validar.datosClienta(data);
  if (!datos.telefono) throw new AppError('El celular es obligatorio (te avisamos cuando tu pedido esté listo).');
  await coincideConDni(datos);
  await revisarEliminada(datos.documento, datos.correo, datos.telefono);
  return null; // se crea al registrar la venta (dentro del cobro), para no dejar registros si el pago falla
}

// Contraentrega no cobra por adelantado y el stock se aparta al pedir: sin tope, alguien podría vaciar la tienda con
// pedidos falsos. Máximo WEB_MAX_CONTRAENTREGA (2) sin entregar por persona, reconocida por su DNI, su correo o el
// celular de la entrega (cambiar solo uno de ellos no basta).
// El correo se compara "de bandeja": ana+1@gmail.com, a.n.a@gmail.com y ana@gmail.com llegan al mismo buzón, así que
// cuentan como la misma persona (si no, con alias se saltaba el tope)
function bandeja(correo) {
  const [usuario, dominio] = String(correo || '').toLowerCase().trim().split('@');
  if (!usuario || !dominio) return '';
  let u = usuario.split('+')[0];
  const gmail = dominio === 'gmail.com' || dominio === 'googlemail.com';
  if (gmail) u = u.replace(/\./g, '');
  return `${u}@${gmail ? 'gmail.com' : dominio}`;
}

async function limiteContraentrega(dni, correo, celular) {
  const max = Number(process.env.WEB_MAX_CONTRAENTREGA) || 2;
  // Los pedidos por pagar al recibir sin entregar son pocos: se traen todos y se comparan aquí
  const [pendientes] = await pool.query(
    `SELECT c.documento, c.correo, v.celular_envio FROM ventas v JOIN pagos p ON p.id = v.pago_id JOIN clientes c ON c.id = v.cliente_id
      WHERE v.contraentrega = 1 AND p.estado = 'Pendiente' AND v.entrega IN ('Por enviar', 'En camino')`);
  const mia = bandeja(correo);
  const n = pendientes.filter(x => x.documento === dni || x.celular_envio === celular || (mia && bandeja(x.correo) === mia)).length;
  if (n >= max) {
    throw new AppError(`Ya tienes ${n} pedido(s) por pagar al recibir. Cuando los recibas podrás pedir otro así, o paga ahora con tarjeta.`, 409);
  }
}

const pedidosEnCurso = new Set();
async function pedidoConClave(clave) {
  const [[v]] = await pool.query('SELECT pago_id, costo_envio FROM ventas WHERE clave_pedido = ?', [clave]);
  return v ? { ...(await resumenPago(v.pago_id)), contraentrega: true, envio: Number(v.costo_envio), repetido: true } : null;
}

async function comprar(data) {
  const previo = await yaPagado(data.clave);
  if (previo) return previo;
  const carrito = Array.isArray(data.carrito) ? data.carrito.slice(0, 30) : [];
  if (!carrito.length) throw new AppError('Tu carrito está vacío.');
  // Primero el correo verificado y recién después se busca el DNI: así la tienda no revela quién es socia
  const correoVerificado = await verificacion.exigirToken(data.correo, data.verificacion);
  const existente = await clienteParaCompra(data);
  return registrarCompra(data, carrito, existente, correoVerificado);
}

// Lo común a la tienda web y a la de la app: precio, envío, contraentrega con su tope, cobro y registro.
// existente = la clienta ya identificada (null = visitante nueva, solo en la web)
async function registrarCompra(data, carrito, existente, correoVerificado) {
  const cot = await require('../repositories/ventaRepository').cotizar(carrito, existente ? existente.id : null);
  const subtotal = cot.total; // socia: con su descuento
  // Delivery: dirección y costo del envío (gratis desde el monto configurado); contraentrega = paga al recibir
  const envio = armarEnvio(data, precioNormal(cot));
  const total = (Math.round(subtotal * 100) + Math.round((envio ? envio.costo : 0) * 100)) / 100;
  if (envio && envio.contraentrega) envio.paga_con = pagaCon(data.paga_con, total);
  const datosNueva = existente ? null : validar.datosClienta(data);
  const nombre = existente ? existente.nombre : datosNueva.nombre;
  const correo = correoVerificado;
  const unidades = carrito.reduce((s, x) => s + (parseInt(x.cantidad, 10) || 0), 0);

  const compra = { cliente_id: existente ? existente.id : null, datos_nueva: datosNueva, carrito, correo: correoVerificado, envio };
  if (envio && envio.contraentrega) {
    // Doble clic o reenvío: la misma clave nunca crea dos pedidos (la que llega al mismo tiempo espera la respuesta)
    const clave = require('./pagoOnlineService').validarClave(data.clave);
    const repetido = await pedidoConClave(clave);
    if (repetido) return repetido;
    if (pedidosEnCurso.has(clave)) throw new AppError('Tu pedido ya se está registrando, espera un momento.', 409);
    pedidosEnCurso.add(clave);
    try {
      // Contar y registrar van juntos bajo un candado: varios pedidos enviados a la vez no pasan todos el tope
      const reg = await require('../utils/candado').conCandado('contraentrega', async () => {
        await limiteContraentrega(existente ? existente.documento : validar.dni(data.documento), correoVerificado, envio.celular);
        envio.clave = clave;
        // Sin pasarela: el pedido se registra con el pago Pendiente; recepción lo cobra al entregarlo
        try { return await REGISTRAR.pedido(compra, 'Efectivo'); } catch (e) {
          if (await pedidoConClave(clave)) return null; // otro servidor o proceso lo registró primero
          throw e;
        }
      });
      if (!reg) return await pedidoConClave(clave);
      CONFIRMAR.pedido(reg.pago.id, compra);
      return { ...(await resumenPago(reg.pago.id)), contraentrega: true, envio: envio.costo };
    } finally { pedidosEnCurso.delete(clave); }
  }
  const r = await cobrarYRegistrar(
    { clave: data.clave, token: data.token, pago: data.pago, email: correo, monto: total, concepto: `Pedido web (${unidades} unid.) · ${nombre}`, cliente_id: compra.cliente_id,
      pendiente: { tipo: 'pedido', datos: compra } },
    (metodo) => REGISTRAR.pedido(compra, metodo));
  const resumen = { ...(await resumenPago(r.transaccion.pago_id)), referencia: r.transaccion.referencia, repetido: r.repetido };
  if (!r.repetido) CONFIRMAR.pedido(r.transaccion.pago_id, compra);
  return resumen;
}

// Vuelto del delivery: con cuánto pagará en efectivo la clienta que paga al recibir ("compra S/ 150 y paga con S/ 200").
// Vacío o igual al total = paga exacto (o con Yape, Plin o tarjeta): null. El vuelto máximo es S/ 200 (un billete).
const VUELTO_MAXIMO = 200;
function pagaCon(valor, total) {
  if (valor === undefined || valor === null || valor === '') return null;
  const n = Number(String(valor).replace(',', '.'));
  if (!isFinite(n) || n <= 0) throw new AppError('Escribe con cuánto pagarás en efectivo (por ejemplo 200).');
  const c = Math.round(n * 100), t = Math.round(total * 100);
  if (c < t) throw new AppError(`Con S/ ${(c / 100).toFixed(2)} no alcanza: el total es S/ ${(t / 100).toFixed(2)}.`);
  if (c - t > VUELTO_MAXIMO * 100) throw new AppError(`El repartidor lleva como máximo S/ ${VUELTO_MAXIMO} de vuelto. Elige un monto más cercano al total (S/ ${(t / 100).toFixed(2)}).`);
  return c === t ? null : c / 100;
}

// Precio del carrito antes de pagar. Con el correo ya verificado y el DNI de una socia (con el mismo celular o
// correo registrado en el gimnasio) le sale su descuento; si no es socia, el precio normal. Mismos pasos que
// comprar(): sin correo verificado no responde, así la tienda no revela quién es socia.
// El envío gratis se mide con el precio normal: el descuento de socia nunca le quita el envío gratis (la tienda
// muestra "envío gratis" con el precio normal antes de saber si es socia)
const precioNormal = (c) => (Math.round(c.total * 100) + Math.round((c.descuento || 0) * 100) + Math.round((c.descuento_combos || 0) * 100)) / 100;

// Distrito elegido al cotizar (el costo del envío depende del distrito); sin distrito, el costo general
const distritoCotizado = (data) => (data.envio && typeof data.envio.distrito === 'string' ? data.envio.distrito.slice(0, 80) : '');

function armarEnvio(data, subtotal) {
  if (data.entrega !== 'Delivery') return null;
  const delivery = require('./deliveryService');
  const envio = delivery.validarEnvio(data.envio || {}, { contraentrega: data.contraentrega === true || data.contraentrega === 'true' });
  return { ...envio, costo: delivery.costoEnvio(subtotal, envio.distrito) };
}

async function cotizarPedido(data) {
  const carrito = Array.isArray(data.carrito) ? data.carrito.slice(0, 30) : [];
  if (!carrito.length) throw new AppError('Tu carrito está vacío.');
  await verificacion.exigirToken(data.correo, data.verificacion);
  const existente = await clienteParaCompra(data);
  const c = await require('../repositories/ventaRepository').cotizar(carrito, existente ? existente.id : null);
  const envio = data.entrega === 'Delivery' ? require('./deliveryService').costoEnvio(precioNormal(c), distritoCotizado(data)) : 0;
  return { subtotal: (Math.round(c.total * 100) + Math.round((c.descuento_combos || 0) * 100)) / 100, envio, total: (Math.round(c.total * 100) + Math.round(envio * 100)) / 100, descuento: c.descuento, socia: c.socia && c.descuento > 0,
    descuento_combos: c.descuento_combos || 0, combos: c.combos || [] };
}

// ---------- Tienda de la app (socia con su sesión de Mi cuenta) ----------
// La app ya sabe quién es (entró con su DNI y contraseña): no se le pide otra vez el DNI ni el código del correo.
// Compra a nombre de la cuenta elegida (un apoderado puede comprar para su hija), que debe seguir activa.
async function clientaDeLaApp(clienteId) {
  const c = await Cliente.findByPk(clienteId);
  if (!c || c.estado !== 'Activo') throw new AppError('Tu cuenta no está activa. Acércate a recepción.', 403);
  return c;
}
const carritoDe = (data) => {
  const carrito = Array.isArray(data.carrito) ? data.carrito.slice(0, 30) : [];
  if (!carrito.length) throw new AppError('Tu carrito está vacío.');
  return carrito;
};

async function cotizarEnApp(clienteId, data) {
  const carrito = carritoDe(data);
  const c = await require('../repositories/ventaRepository').cotizar(carrito, (await clientaDeLaApp(clienteId)).id);
  const envio = data.entrega === 'Delivery' ? require('./deliveryService').costoEnvio(precioNormal(c), distritoCotizado(data)) : 0;
  return { subtotal: (Math.round(c.total * 100) + Math.round((c.descuento_combos || 0) * 100)) / 100, envio, total: (Math.round(c.total * 100) + Math.round(envio * 100)) / 100, descuento: c.descuento, socia: c.socia && c.descuento > 0,
    descuento_combos: c.descuento_combos || 0, combos: c.combos || [] };
}

async function comprarEnApp(clienteId, data) {
  const previo = await yaPagado(data.clave);
  if (previo) return previo;
  const carrito = carritoDe(data);
  const cliente = await clientaDeLaApp(clienteId);
  // Correo para el comprobante: el suyo, o uno interno si no dio correo (igual que en la renovación)
  return registrarCompra(data, carrito, cliente, cliente.correo || correoGenerico(cliente.id));
}

async function resumenPago(pagoId) {
  const [[p]] = await pool.query(
    `SELECT p.comprobante, p.monto, p.concepto, DATE_FORMAT(cm.fecha_inicio, '%Y-%m-%d') AS inicio, DATE_FORMAT(cm.fecha_vencimiento, '%Y-%m-%d') AS vence
     FROM pagos p LEFT JOIN clientes_membresias cm ON cm.id = p.membresia_id WHERE p.id = ?`, [pagoId]);
  return p ? { comprobante: p.comprobante, monto: Number(p.monto), concepto: p.concepto, inicio: p.inicio, vence: p.vence } : {};
}

module.exports = { precioInscripcion,
  renovarCuenta, planes, productos, consultarSocia, revisarInscripcion, inscribir, renovar, comprar, cotizarPedido, cotizarEnApp, comprarEnApp, coincideConDni, REGISTRAR, CONFIRMAR, COTIZAR };
