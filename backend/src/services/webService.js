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
  const hasta = c.oferta_hasta instanceof Date ? require('../utils/constantes').fechaLocal(c.oferta_hasta) : c.oferta_hasta;
  const { precio_oferta, oferta_hasta, precio_vigente, en_oferta, ...resto } = c;
  return { ...resto, precio: precio_vigente, ...(en_oferta ? { precio_normal: Number(item.precio), oferta_hasta: hasta || null } : {}) };
}
async function planes() {
  const [filas] = await pool.query(
    "SELECT id, nombre, precio, precio_oferta, oferta_hasta, duracion_dias, beneficios FROM membresias WHERE estado = 'Activo' ORDER BY duracion_dias, precio");
  return filas.map(publicarPrecio);
}

async function productos() {
  const [filas] = await pool.query(
    `SELECT id, nombre, categoria, presentacion, precio, precio_oferta, oferta_hasta, imagen, imagenes, descripcion, stock
     FROM productos WHERE estado = 'Activo' AND stock > 0 ORDER BY categoria, nombre`);
  return filas.map(p => {
    let imagenes = p.imagenes;
    if (typeof imagenes === 'string') { try { imagenes = JSON.parse(imagenes); } catch (e) { imagenes = []; } }
    const { precio, precio_normal, oferta_hasta } = publicarPrecio(p);
    return {
      id: p.id, nombre: p.nombre, categoria: p.categoria, presentacion: p.presentacion, descripcion: p.descripcion,
      precio, ...(precio_normal ? { precio_normal, oferta_hasta } : {}),
      imagen: p.imagen, imagenes: Array.isArray(imagenes) ? imagenes : [],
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
  const plan = await Membresia.findOne({ where: { id: planId, estado: 'Activo' } });
  if (!plan) throw new AppError('La membresía elegida ya no está disponible. Recarga la página.');
  return plan;
}

const notificaciones = require('./notificacionesService');

// ---------- Registro de cada compra ----------
// Se ejecuta al aprobarse el cobro: en el momento, o más tarde si el pago quedó en revisión
// (pagosPendientesService). Por eso reciben solo datos guardables en la BD, nunca objetos de la petición.
const REGISTRAR = {
  async inscripcion({ datos, fecha_nacimiento, plan_nombre, ip }, metodo) {
    await revisarEliminada(datos.documento, datos.correo); // si falla tras cobrar, el pago se reembolsa solo
    const res = await inscripcionService.procesarInscripcionCompleta(
      { ...datos, fecha_nacimiento, membresia_tipo: plan_nombre, metodo_pago: metodo }, null, { canal: 'En línea', ip });
    await verificacion.marcarCliente(res.cliente.id, datos.correo);
    await notificaciones.ventaWeb('inscripcion', res.pago && res.pago.id, plan_nombre); // campana del panel
    return res;
  },
  async renovacion({ cliente_id, plan_id }, metodo) {
    const r = await renovacionService.renovar({ cliente_id, plan_id, metodo_pago: metodo }, null, { canal: 'En línea' });
    await notificaciones.ventaWeb('renovacion', r && r.pago && r.pago.id, r && r.plan && r.plan.nombre);
    return r;
  },
  async pedido({ cliente_id, datos_nueva, carrito, correo }, metodo) {
    if (!cliente_id) await revisarEliminada(datos_nueva.documento, datos_nueva.correo); // tras cobrar: se reembolsa solo
    const id = cliente_id || (await require('./clienteService').crearCliente(datos_nueva, null)).id;
    const v = await ventaService.procesarVenta(id, carrito, metodo, null, null, { canal: 'En línea', entrega: 'Por recoger' });
    await verificacion.marcarCliente(id, correo);
    await notificaciones.ventaWeb('pedido', v.pagoId, `${carrito.reduce((n, i) => n + Number(i.cantidad || 0), 0)} producto(s)`);
    return { pago: { id: v.pagoId, cliente_id: id }, venta: v };
  }
};

// Correo de confirmación tras registrar (la bienvenida de la inscripción la envía inscripcionService)
const CONFIRMAR = {
  inscripcion: () => {},
  renovacion: (pagoId) => correos.renovacion(pagoId),
  pedido: (pagoId, d) => correos.pedidoWeb(pagoId, d.correo)
};

// Precio que se cobraría HOY: un pago que estuvo en revisión no se registra si el precio cambió
const COTIZAR = {
  inscripcion: async (d) => precioVigente(await planActivo(d.plan_id)),
  renovacion: async (d) => precioVigente(await planActivo(d.plan_id)),
  pedido: (d) => require('../repositories/ventaRepository').calcularTotal(d.carrito)
};

// Clienta dada de baja que vuelve por la web: se reactiva sola solo si escribe el MISMO DNI y el MISMO correo que
// tenía registrados (el correo ya está verificado con el código: demuestra que es ella). Si no coinciden, o la baja
// no tenía correo, va a recepción con su DNI (otra persona con su DNI vería su historial en Mi cuenta).
// Al reactivarse se borra su biometría y vuelve a pedirse la autorización (rostro y huella se registran en recepción).
async function revisarEliminada(documento, correo) {
  const criterios = [documento && { documento }, correo && { correo }].filter(Boolean);
  if (!criterios.length) return;
  const eliminadas = await Cliente.findAll({ where: { [Op.or]: criterios, estado: 'Eliminado' } });
  if (!eliminadas.length) return;
  const misma = (c) => c.documento === documento && c.correo && correo && c.correo.toLowerCase() === String(correo).toLowerCase();
  if (eliminadas.length !== 1 || !misma(eliminadas[0])) {
    throw new AppError('Tus datos tienen un registro anterior en el gimnasio. Acércate a recepción con tu DNI para reactivarlo.', 409);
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

async function inscribir(data, ip) {
  const previo = await yaPagado(data.clave);
  if (previo) return previo;
  const plan = await planActivo(data.plan_id);
  const datos = validar.datosClienta(data);
  if (!datos.telefono) throw new AppError('El celular es obligatorio.');
  if (!datos.correo) throw new AppError('El correo es obligatorio (ahí te enviamos la confirmación).');
  if (data.acepta_terminos !== true && data.acepta_terminos !== 'true') throw new AppError('Debes aceptar los términos y condiciones.');
  const { fecha, edad } = require('./consentimientoService').validarNacimiento(data.fecha_nacimiento);
  if (edad < require('./consentimientoService').MAYORIA_EDAD) throw new AppError('Las menores de edad se inscriben en la sede, junto a su madre, padre o tutor.');
  await verificacion.exigirToken(datos.correo, data.verificacion);
  // Recién con el correo verificado se dice si el DNI ya es socia: antes, cualquiera podía averiguarlo probando DNIs
  const activa = await Cliente.findOne({ where: { documento: datos.documento, estado: 'Activo' } });
  if (activa) throw new AppError('Ese DNI ya está registrado como socia. Usa la opción "Ya soy socia, renovar".');
  await revisarEliminada(datos.documento, datos.correo);

  const compra = { datos, fecha_nacimiento: fecha, plan_id: plan.id, plan_nombre: plan.nombre, ip };
  const r = await cobrarYRegistrar(
    { clave: data.clave, token: data.token, pago: data.pago, email: datos.correo, monto: precioVigente(plan), concepto: `Inscripción web - ${plan.nombre} (${datos.nombre})`,
      pendiente: { tipo: 'inscripcion', datos: compra } },
    (metodo) => REGISTRAR.inscripcion(compra, metodo));
  return { ...(await resumenPago(r.transaccion.pago_id)), referencia: r.transaccion.referencia, repetido: r.repetido };
}

// ---------- Renovación web (socia existente) ----------
async function renovar(data) {
  const previo = await yaPagado(data.clave);
  if (previo) return previo;
  const cliente = await identificarSocia(data);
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
// Socia: se identifica con DNI + celular/correo. Visitante nueva: se registra como clienta (sin membresía).
async function clienteParaCompra(data) {
  const dni = validar.dni(data.documento);
  const existente = await Cliente.findOne({ where: { documento: dni } });
  if (existente && existente.estado !== 'Eliminado') return identificarSocia({ documento: dni, telefono: data.telefono, correo: data.correo });
  const datos = validar.datosClienta(data);
  if (!datos.telefono) throw new AppError('El celular es obligatorio (te avisamos cuando tu pedido esté listo).');
  await revisarEliminada(datos.documento, datos.correo);
  return null; // se crea al registrar la venta (dentro del cobro), para no dejar registros si el pago falla
}

async function comprar(data) {
  const previo = await yaPagado(data.clave);
  if (previo) return previo;
  const carrito = Array.isArray(data.carrito) ? data.carrito.slice(0, 30) : [];
  if (!carrito.length) throw new AppError('Tu carrito está vacío.');
  // Primero el correo verificado y recién después se busca el DNI: así la tienda no revela quién es socia
  const correoVerificado = await verificacion.exigirToken(data.correo, data.verificacion);
  const existente = await clienteParaCompra(data);
  const total = await require('../repositories/ventaRepository').calcularTotal(carrito);
  const datosNueva = existente ? null : validar.datosClienta(data);
  const nombre = existente ? existente.nombre : datosNueva.nombre;
  const correo = correoVerificado;
  const unidades = carrito.reduce((s, x) => s + (parseInt(x.cantidad, 10) || 0), 0);

  const compra = { cliente_id: existente ? existente.id : null, datos_nueva: datosNueva, carrito, correo: correoVerificado };
  const r = await cobrarYRegistrar(
    { clave: data.clave, token: data.token, pago: data.pago, email: correo, monto: total, concepto: `Pedido web (${unidades} unid.) · ${nombre}`, cliente_id: compra.cliente_id,
      pendiente: { tipo: 'pedido', datos: compra } },
    (metodo) => REGISTRAR.pedido(compra, metodo));
  const resumen = { ...(await resumenPago(r.transaccion.pago_id)), referencia: r.transaccion.referencia, repetido: r.repetido };
  if (!r.repetido) CONFIRMAR.pedido(r.transaccion.pago_id, compra);
  return resumen;
}

async function resumenPago(pagoId) {
  const [[p]] = await pool.query(
    `SELECT p.comprobante, p.monto, p.concepto, DATE_FORMAT(cm.fecha_inicio, '%Y-%m-%d') AS inicio, DATE_FORMAT(cm.fecha_vencimiento, '%Y-%m-%d') AS vence
     FROM pagos p LEFT JOIN clientes_membresias cm ON cm.id = p.membresia_id WHERE p.id = ?`, [pagoId]);
  return p ? { comprobante: p.comprobante, monto: Number(p.monto), concepto: p.concepto, inicio: p.inicio, vence: p.vence } : {};
}

module.exports = { planes, productos, consultarSocia, inscribir, renovar, comprar, REGISTRAR, CONFIRMAR, COTIZAR };
