// =============================================
// GIRL FIT - Delivery de la tienda web con seguimiento
// =============================================
// Pedido del docente. La clienta pide sus suplementos a domicilio desde la tienda web y sigue su pedido en Mi cuenta;
// recepción lo maneja en Historial de Ventas. Estados: Por enviar -> En camino (se anota quién lo lleva) -> Entregado.
// Envío: costo fijo, gratis desde un monto, solo a los distritos de la lista (Delivery -> Configuración). Pago en línea o contraentrega (efectivo, Yape, Plin o tarjeta al
// recibir): el pago queda Pendiente y, al entregarlo, se cobra y entra a la caja de ese día.
const { marca } = require('../utils/marca');
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const validar = require('../utils/validar');
const configWeb = require('./configWebService');

const POR_DEFECTO = { activo: true, costo: 10, gratis_desde: 150 };
// Distritos a los que llega el delivery (por ahora solo Chiclayo y alrededores; las 2 sedes están en Chiclayo).
// Se cambian en el panel: Delivery -> Configuración. La tienda y la postulación de repartidores usan esta lista.
const DISTRITOS_POR_DEFECTO = ['Chiclayo', 'José Leonardo Ortiz', 'La Victoria', 'Pimentel', 'Pomalca', 'Picsi', 'Reque', 'Lambayeque', 'Monsefú'];
const MAX_DISTRITOS = 30;
// Condiciones que el repartidor acepta al postular (página "Trabaja con nosotros"). El gimnasio las cambia en
// Delivery -> Configuración; cada postulación guarda una copia del texto que aceptó.
const MAX_CONDICIONES = 4000;
const CONDICIONES_POR_DEFECTO = [
  'Recojo los pedidos en el gimnasio solo cuando estén marcados como listos en mi portal y los llevo a la dirección indicada.',
  'Trato a las clientas con respeto. Uso su dirección y su celular solo para la entrega: no los guardo ni los comparto.',
  'Si la clienta paga al recibir, anoto en el portal cómo me pagó (y el número de operación si es Yape o Plin) y entrego el efectivo al gimnasio el mismo día.',
  'Cuido los productos en el camino. Si se pierden o se dañan, aviso de inmediato al gimnasio.',
  'Si reparto en moto o auto, mantengo vigentes mi licencia y mi SOAT.',
  'Mi PIN es personal: no lo comparto con nadie.',
  'El pago por cada entrega se acuerda con el gimnasio.',
  'El gimnasio puede desactivar mi cuenta si no cumplo estas condiciones.'
].map(x => `- ${x}`).join('\n');
// Texto de las condiciones que llega del panel (vacío = las de por defecto)
function leerCondiciones(valor) {
  const t = String(valor === undefined || valor === null ? '' : valor).replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').trim();
  if (!t) return null;
  if (t.length > MAX_CONDICIONES) throw new AppError(`Las condiciones pueden tener como máximo ${MAX_CONDICIONES} caracteres.`);
  if (/[<>]/.test(t)) throw new AppError('Las condiciones no pueden llevar los signos < ni >.');
  return t;
}
// Para comparar sin tildes ni mayúsculas: "Jose Leonardo Ortiz" = "José Leonardo Ortiz"
const clave = (t) => String(t || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
// Tarjeta = POS portátil del repartidor
const METODOS_CONTRAENTREGA = ['Efectivo', 'Yape', 'Plin', 'Tarjeta'];
const avisar = () => require('../sockets/web').avisarWeb(['cuentas', 'pedidos', 'delivery', 'caja']);

// ---------- Configuración (Gestión de Tienda) ----------
function config() {
  const c = configWeb.leer().delivery || {};
  const r = {
    activo: c.activo !== undefined ? !!c.activo : POR_DEFECTO.activo,
    costo: c.costo !== undefined ? Number(c.costo) : POR_DEFECTO.costo,
    // Guardado vacío (null) = el envío nunca es gratis; sin guardar todavía = el monto por defecto
    gratis_desde: 'gratis_desde' in c ? (c.gratis_desde === null ? null : Number(c.gratis_desde)) : POR_DEFECTO.gratis_desde,
    distritos: Array.isArray(c.distritos) && c.distritos.length ? c.distritos : DISTRITOS_POR_DEFECTO,
    // { distrito: costo } para los que cobran distinto al costo general (solo distritos de la lista)
    costos_distrito: {},
    condiciones_repartidor: typeof c.condiciones_repartidor === 'string' && c.condiciones_repartidor.trim() ? c.condiciones_repartidor : CONDICIONES_POR_DEFECTO
  };
  const guardados = c.costos_distrito && typeof c.costos_distrito === 'object' ? c.costos_distrito : {};
  for (const d of r.distritos) if (guardados[d] !== undefined && isFinite(Number(guardados[d]))) r.costos_distrito[d] = Number(guardados[d]);
  return r;
}

// El distrito escrito o elegido, con el nombre de la lista; null si el delivery no llega ahí
function distritoDeLaZona(texto, c = config()) {
  const k = clave(texto);
  return k ? c.distritos.find(d => clave(d) === k) || null : null;
}

// Lista de distritos que llega del panel (array o texto separado por comas o renglones)
function leerDistritos(valor) {
  const lista = (Array.isArray(valor) ? valor : String(valor || '').split(/[,\n]/)).map(x => String(x).trim().replace(/\s+/g, ' ')).filter(Boolean);
  if (!lista.length) throw new AppError('Escribe al menos un distrito al que llegue el delivery.');
  if (lista.length > MAX_DISTRITOS) throw new AppError(`Escribe como máximo ${MAX_DISTRITOS} distritos.`);
  lista.forEach(x => validar.textoLibre(x, { campo: 'El distrito', max: 40 }));
  return lista.filter((x, i) => lista.findIndex(y => clave(y) === clave(x)) === i);
}

function guardarConfig(d = {}) {
  const previa = config();
  const distritos = d.distritos === undefined ? previa.distritos : leerDistritos(d.distritos);
  const nueva = {
    activo: d.activo === true || d.activo === 'true',
    costo: validar.monto(d.costo, { campo: 'El costo del envío', min: 0, permiteMin: true, max: 500 }),
    // Vacío = el envío nunca es gratis
    gratis_desde: d.gratis_desde === '' || d.gratis_desde === null || d.gratis_desde === undefined
      ? null : validar.monto(d.gratis_desde, { campo: 'El monto para envío gratis', min: 0, permiteMin: true, max: 100000 }),
    distritos,
    // Sin enviar = se conservan los de antes (de los distritos que siguen en la lista)
    costos_distrito: leerCostosDistrito(d.costos_distrito === undefined ? previa.costos_distrito : d.costos_distrito, distritos),
    condiciones_repartidor: d.condiciones_repartidor === undefined ? previa.condiciones_repartidor : (leerCondiciones(d.condiciones_repartidor) || CONDICIONES_POR_DEFECTO)
  };
  configWeb.guardarAjustes({ delivery: nueva });
  require('../sockets/web').avisarWeb(['productos', 'delivery']);
  return config();
}

// Costo del envío para un pedido de "subtotal" soles al "distrito": el costo propio de ese distrito o, si no tiene,
// el costo general. Gratis desde el monto configurado (para todos los distritos).
function costoEnvio(subtotal, distrito, c = config()) {
  if (c.gratis_desde !== null && Math.round(subtotal * 100) >= Math.round(c.gratis_desde * 100)) return 0;
  return costoDelDistrito(distrito, c);
}
function costoDelDistrito(distrito, c = config()) {
  const d = distrito ? distritoDeLaZona(distrito, c) : null;
  return d && c.costos_distrito[d] !== undefined ? c.costos_distrito[d] : c.costo;
}

// Costos por distrito que llegan del panel ({ "Pimentel": "12" }); vacío = usa el costo general.
// Solo se guardan los de distritos de la lista, con el nombre de la lista.
function leerCostosDistrito(valor, distritos) {
  const salida = {};
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return salida;
  for (const [nombre, monto] of Object.entries(valor).slice(0, MAX_DISTRITOS * 2)) {
    if (monto === '' || monto === null || monto === undefined) continue;
    const d = distritoDeLaZona(nombre, { distritos });
    if (!d) continue;
    salida[d] = validar.monto(monto, { campo: `El costo del envío a ${d}`, min: 0, permiteMin: true, max: 500 });
  }
  return salida;
}

// Datos de envío del formulario de la web, listos para guardar (lanza AppError con un mensaje claro)
function validarEnvio(d = {}, { contraentrega = false } = {}) {
  if (!config().activo) throw new AppError('Por ahora no hacemos delivery: puedes recoger tu pedido en el gimnasio.');
  const direccion = validar.textoLibre(d.direccion, { campo: 'La dirección de entrega', obligatorio: true, max: 200, real: true, min: 5 });
  if (direccion.length < 8) throw new AppError('Escribe la dirección completa (calle, número y, si tiene, departamento).');
  const c = config();
  const escrito = validar.textoLibre(d.distrito, { campo: 'El distrito', obligatorio: true, max: 80 });
  const distrito = distritoDeLaZona(escrito, c);
  if (!distrito) throw new AppError(`Por ahora el delivery llega solo a ${c.distritos.join(', ')}. Puedes recoger tu pedido en el gimnasio.`);
  return {
    direccion,
    distrito,
    referencia: validar.textoLibre(d.referencia, { campo: 'La referencia', max: 200, real: true }),
    celular: validar.celular(d.celular, { campo: 'El celular para la entrega', obligatorio: true }),
    ...puntoMapa(d.lat, d.lng),
    contraentrega: !!contraentrega
  };
}

// Punto exacto que la clienta marcó en el mapa (opcional: si no lo marca, el repartidor usa la dirección escrita)
function puntoMapa(lat, lng) {
  if ((lat === undefined || lat === null || lat === '') && (lng === undefined || lng === null || lng === '')) return { lat: null, lng: null };
  const la = Number(lat), ln = Number(lng);
  // Perú, con margen
  if (!isFinite(la) || !isFinite(ln) || la < -19 || la > 0.5 || ln < -82 || ln > -68) throw new AppError('El punto del mapa está fuera de la zona de entrega. Vuelve a marcarlo.');
  return { lat: +la.toFixed(6), lng: +ln.toFixed(6) };
}

// ---------- Recepción ----------
// Notificación en la app de la clienta: su pedido salió o llegó (sin esperar: no frena la entrega)
function avisarClienta(ventaId, entrega) {
  pool.query('SELECT cliente_id FROM ventas WHERE id = ?', [Number(ventaId)]).then(([[x]]) => {
    if (!x || !x.cliente_id) return;
    const aviso = entrega === 'En camino'
      ? { titulo: '🛵 Tu pedido está en camino', cuerpo: 'Ya salió del gimnasio. Síguelo en vivo en la app (Tienda → Mis pedidos).' }
      : { titulo: '✅ Tu pedido llegó', cuerpo: '¡Gracias por tu compra en ' + marca() + '! Disfrútalo.' };
    return require('./pushService').aClientes([x.cliente_id], { ...aviso, datos: { pestana: 'tienda' } });
  }).catch(e => console.error('[delivery] aviso a la clienta:', e.message));
}

async function venta(ventaId) {
  const [[v]] = await pool.query(
    `SELECT v.id, v.entrega, v.tipo_entrega, v.contraentrega, v.total, v.pago_id, v.repartidor_id, p.estado AS estado_pago
       FROM ventas v JOIN pagos p ON p.id = v.pago_id WHERE v.id = ?`, [Number(ventaId)]);
  if (!v) throw new AppError('No encontramos ese pedido.', 404);
  if (v.estado_pago === 'Cancelado') throw new AppError('Ese pedido se anuló.', 409);
  return v;
}

// Sale del gimnasio: se anota quién lo lleva (repartidor, mototaxi, aplicativo...)
async function enviar(ventaId, repartidor, usuarioId) {
  const quien = validar.textoLibre(repartidor, { campo: 'Quién lleva el pedido', obligatorio: true, max: 100, real: true });
  const v = await venta(ventaId);
  if (v.tipo_entrega !== 'Delivery') throw new AppError('Ese pedido es para recoger en el gimnasio.');
  if (v.entrega !== 'Por enviar') throw new AppError(v.entrega === 'En camino' ? 'Ese pedido ya está en camino.' : 'Ese pedido ya se entregó.', 409);
  // Solo si el pago no se anuló mientras tanto (la clienta pudo cancelarlo desde Mi cuenta en ese momento)
  const [r] = await pool.query(
    `UPDATE ventas v JOIN pagos p ON p.id = v.pago_id SET v.entrega = 'En camino', v.repartidor = ?, v.enviado_en = NOW(), v.enviado_por = ?
      WHERE v.id = ? AND v.entrega = 'Por enviar' AND p.estado <> 'Cancelado'`,
    [quien, usuarioId, v.id]);
  if (!r.affectedRows) throw new AppError('Ese pedido cambió mientras tanto (se canceló o ya salió). Actualiza la lista.', 409);
  avisar();
  avisarClienta(v.id, 'En camino');
  return { id: v.id, entrega: 'En camino', repartidor: quien };
}

// Llegó a la clienta. Contraentrega: se cobra ahora; el efectivo de un repartidor del gimnasio entra a la caja cuando lo rinde.
async function entregar(ventaId, usuarioId, { metodo_pago, operacion, partes } = {}) {
  const v = await venta(ventaId);
  if (v.tipo_entrega !== 'Delivery') throw new AppError('Ese pedido es para recoger en el gimnasio.');
  if (v.entrega === 'Entregado') throw new AppError('Ese pedido ya se entregó.', 409);
  if (v.entrega !== 'En camino') throw new AppError('Primero márcalo como "En camino" (anota quién lo lleva).', 409);
  // Yape o Plin al recibir: el número de operación del comprobante que muestra la clienta (y que no se haya usado antes)
  const cobra = v.contraentrega && v.estado_pago === 'Pendiente';
  let op = null;
  let partesLimpias = null;
  if (cobra && metodo_pago === 'Mixto') {
    // En partes al recibir (ej.: 30 en efectivo y 20 por Yape): cada parte con efectivo, Yape, Plin o tarjeta
    const [[pg]] = await pool.query('SELECT monto FROM pagos WHERE id = ?', [v.pago_id]);
    const pagoPartes = require('../utils/pagoPartes');
    partesLimpias = pagoPartes.validarPartes(partes, pg.monto);
    if (partesLimpias.some(p => !METODOS_CONTRAENTREGA.includes(p.metodo_pago))) throw new AppError('Al recibir se paga con efectivo, Yape, Plin o tarjeta.');
    await require('../utils/operacion').noRepetidas(partesLimpias.filter(p => p.operacion).map(p => ({ metodo: p.metodo_pago, operacion: p.operacion })));
  } else if (cobra) {
    if (!METODOS_CONTRAENTREGA.includes(metodo_pago)) throw new AppError('Indica cómo pagó al recibir: efectivo, Yape, Plin, tarjeta o en partes.');
    const numeros = require('../utils/operacion');
    op = numeros.limpiar(metodo_pago, operacion);
    await numeros.noRepetidas([{ metodo: metodo_pago, operacion: op }]);
  }
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    // Se vuelve a leer con bloqueo: si mientras tanto anularon el pago o ya lo entregaron, no se toca nada
    const [[ahora]] = await conn.query(
      'SELECT v.entrega, p.estado AS estado_pago FROM ventas v JOIN pagos p ON p.id = v.pago_id WHERE v.id = ? FOR UPDATE', [v.id]);
    if (!ahora || ahora.estado_pago === 'Cancelado') throw new AppError('Ese pedido se anuló.', 409);
    if (ahora.entrega !== 'En camino') throw new AppError('Ese pedido ya se entregó.', 409);
    if (cobra) {
      // Si lo cobró un repartidor del gimnasio, el efectivo lo tiene él hasta su rendición (rendicionService)
      const [p] = await conn.query(
        "UPDATE pagos SET estado = 'Pagado', metodo_pago = ?, operacion = ?, canal = 'Presencial', fecha_pago = NOW(), registrado_por = ?, repartidor_id = ? WHERE id = ? AND estado = 'Pendiente'",
        [metodo_pago, op, usuarioId, v.repartidor_id || null, v.pago_id]);
      if (!p.affectedRows) throw new AppError('El pago de ese pedido cambió mientras tanto. Actualiza la lista.', 409);
      if (partesLimpias) await require('../utils/pagoPartes').guardarPartes((sql, params) => conn.query(sql, params), v.pago_id, partesLimpias);
    }
    await conn.query("UPDATE ventas SET entrega = 'Entregado', entregado_en = NOW(), entregado_por = ? WHERE id = ?", [usuarioId, v.id]);
    await conn.commit();
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
  avisar();
  avisarClienta(v.id, 'Entregado');
  return { id: v.id, entrega: 'Entregado', cobrado: !!v.contraentrega };
}

// ---------- Mi cuenta: los pedidos de la clienta con su seguimiento ----------
const PASOS = { Recojo: ['Por recoger', 'Entregado'], Delivery: ['Por enviar', 'En camino', 'Entregado'] };

async function pedidosDeClienta(clienteId) {
  const [filas] = await pool.query(
    `SELECT v.id, DATE_FORMAT(v.fecha_venta, '%Y-%m-%d %H:%i') AS fecha, v.total, v.entrega, v.tipo_entrega, v.direccion_envio, v.distrito_envio,
            v.costo_envio, v.referencia_envio, v.destino_lat, v.destino_lng, v.contraentrega, v.paga_con, v.repartidor, v.repartidor_id, v.listo_en IS NOT NULL AS listo, v.destino_lat IS NOT NULL AS con_mapa,
            DATE_FORMAT(v.enviado_en, '%Y-%m-%d %H:%i') AS enviado_en,
            DATE_FORMAT(v.entregado_en, '%Y-%m-%d %H:%i') AS entregado_en, p.comprobante, p.estado AS estado_pago,
            EXISTS (SELECT 1 FROM fotos_entrega f WHERE f.venta_id = v.id) AS con_foto,
            (v.tipo_entrega = 'Delivery' AND v.contraentrega = 1 AND p.estado = 'Pendiente' AND v.entrega = 'Por enviar' AND v.listo_en IS NULL) AS cancelable,
            (SELECT GROUP_CONCAT(CONCAT(d.cantidad, ' × ', pr.nombre) ORDER BY d.id SEPARATOR ', ') FROM ventas_detalle d JOIN productos pr ON pr.id = d.producto_id WHERE d.venta_id = v.id) AS productos
       FROM ventas v JOIN pagos p ON p.id = v.pago_id
      WHERE v.cliente_id = ? AND v.entrega <> 'Inmediata' AND p.estado <> 'Cancelado'
      ORDER BY v.fecha_venta DESC LIMIT 20`, [clienteId]);
  return filas.map(f => ({
    ...f, total: Number(f.total), costo_envio: Number(f.costo_envio), contraentrega: !!f.contraentrega, listo: !!f.listo, con_mapa: !!f.con_mapa, cancelable: !!f.cancelable, con_foto: !!f.con_foto,
    pasos: PASOS[f.tipo_entrega] || PASOS.Recojo, ...require('./repartidorService').vuelto(f)
  }));
}

// La clienta cancela desde Mi cuenta un pedido que paga al recibir, mientras se prepara (todavía no está listo ni
// salió). El pago queda Anulado (no se borra) y el stock vuelve a la tienda. Pagado en línea: lo anula recepción.
async function cancelarPorClienta(ventaId, clienteIds) {
  const [[v]] = await pool.query(
    `SELECT v.id, v.cliente_id, v.tipo_entrega, v.entrega, v.contraentrega, v.listo_en, v.pago_id, p.estado AS estado_pago, p.comprobante
       FROM ventas v JOIN pagos p ON p.id = v.pago_id WHERE v.id = ?`, [Number(ventaId) || 0]);
  if (!v || !clienteIds.includes(v.cliente_id)) throw new AppError('No encontramos ese pedido en tu cuenta.', 404);
  if (v.estado_pago === 'Cancelado') throw new AppError('Ese pedido ya está cancelado.', 409);
  if (v.tipo_entrega !== 'Delivery' || !v.contraentrega || v.estado_pago !== 'Pendiente') {
    throw new AppError('Este pedido ya está pagado: para cancelarlo comunícate con el gimnasio.', 409);
  }
  if (v.entrega !== 'Por enviar' || v.listo_en) {
    throw new AppError(v.entrega === 'Entregado' ? 'Ese pedido ya se entregó.' : 'Tu pedido ya está listo o en camino: para cancelarlo comunícate con el gimnasio.', 409);
  }
  await require('./pagoService').anular(v.pago_id, 'Cancelado por la clienta desde Mi cuenta', null);
  await require('./notificacionesService').crear({ tipo: 'pedido', titulo: `Pedido ${v.comprobante || '#' + v.id} cancelado por la clienta`,
    detalle: 'Lo canceló desde Mi cuenta antes de que saliera · el stock volvió a la tienda', opcion: 'delivery', enlace: '/delivery', clave: `cancelado:${v.pago_id}` });
  require('../sockets/web').avisarWeb(['cuentas', 'pedidos', 'delivery', 'productos']);
  return { id: v.id, cancelado: true };
}

// ---------- Foto de la entrega ----------
// La toma el repartidor al entregar (obligatoria en su portal). La ven recepción (Delivery) y la clienta (Mi cuenta).
async function guardarFotoEntrega(ventaId, buffer) {
  const foto = await require('../utils/imagen').fotoJpeg(buffer);
  await pool.query('INSERT INTO fotos_entrega (venta_id, foto) VALUES (?, ?) ON DUPLICATE KEY UPDATE foto = VALUES(foto)', [Number(ventaId), foto]);
  return { id: Number(ventaId) };
}
async function tieneFotoEntrega(ventaId) {
  const [[f]] = await pool.query('SELECT 1 AS si FROM fotos_entrega WHERE venta_id = ?', [Number(ventaId) || 0]);
  return !!f;
}
// clienteIds: si llega, solo devuelve la foto si el pedido es de una de esas cuentas (Mi cuenta)
async function fotoEntrega(ventaId, clienteIds = null) {
  if (clienteIds && !clienteIds.length) return null;
  const [[f]] = await pool.query(
    `SELECT f.foto FROM fotos_entrega f JOIN ventas v ON v.id = f.venta_id WHERE f.venta_id = ?${clienteIds ? ' AND v.cliente_id IN (?)' : ''}`,
    clienteIds ? [Number(ventaId) || 0, clienteIds] : [Number(ventaId) || 0]);
  return f ? f.foto : null;
}

module.exports = { guardarFotoEntrega, tieneFotoEntrega, fotoEntrega, cancelarPorClienta, config, guardarConfig, distritoDeLaZona, DISTRITOS_POR_DEFECTO, costoEnvio, validarEnvio, puntoMapa, enviar, entregar, pedidosDeClienta, METODOS_CONTRAENTREGA, avisarClienta };
