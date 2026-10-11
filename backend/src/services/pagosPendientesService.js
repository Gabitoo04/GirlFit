// =============================================
// GIRL FIT - Pagos en línea que quedaron en revisión
// =============================================
// Mercado Pago a veces no aprueba ni rechaza al instante (revisión antifraude, Yape demorado...). El intento
// queda "Pendiente" con los datos de la compra (pagoOnlineService) y se resuelve cuando:
//   - Mercado Pago avisa: POST /api/publico/webhooks/mercadopago, o
//   - la revisión periódica (cada 10 minutos, tareasProgramadas) lo consulta.
// Nunca se confía en el contenido del aviso: el estado SIEMPRE se consulta a la pasarela con nuestras credenciales.
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const { obtenerPasarela } = require('./pasarela');
const { registrarOReembolsar } = require('./pagoOnlineService');

const HORAS_MAXIMAS = Number(process.env.PAGO_PENDIENTE_HORAS) || 48; // después se cancela en la pasarela
const enProceso = new Set(); // aviso y revisión periódica pueden llegar a la vez

async function marcar(id, estado, mensaje) {
  await pool.query(
    `UPDATE transacciones_pasarela SET estado = ?, mensaje = ?, resuelto_en = NOW(), pendiente_datos = NULL
       ${estado === 'Reembolsado' ? ', reembolsado_en = NOW()' : ''} WHERE id = ?`,
    [estado, mensaje.slice(0, 255), id]);
}

// Aprobado en la pasarela: registra la compra con los datos guardados. Si ya no se puede (precio distinto,
// plan desactivado, sin stock...), registrarOReembolsar devuelve el dinero.
async function registrarAprobado(tx, remoto) {
  const web = require('./webService'); // aquí y no arriba: webService también usa pagoOnlineService
  const datos = JSON.parse(tx.pendiente_datos || 'null');
  const tipo = tx.pendiente_tipo;
  const [r] = await pool.query("UPDATE transacciones_pasarela SET estado = 'Aprobado', resuelto_en = NOW() WHERE id = ? AND estado = 'Pendiente'", [tx.id]);
  if (!r.affectedRows) return null; // otro proceso ya la tomó

  try {
    const resultado = await registrarOReembolsar({ txId: tx.id, referencia: tx.referencia }, async (metodo) => {
      if (!datos || !web.REGISTRAR[tipo]) throw new AppError('No se encontraron los datos de la compra.');
      const precioHoy = Number(await web.COTIZAR[tipo](datos));
      const cobrado = Number(remoto.monto !== undefined ? remoto.monto : tx.monto);
      if (Math.abs(precioHoy - Number(tx.monto)) > 0.001 || Math.abs(cobrado - Number(tx.monto)) > 0.001) {
        throw new AppError('El precio cambió mientras el pago estaba en revisión.');
      }
      return web.REGISTRAR[tipo](datos, metodo);
    }, tx.metodo);
    web.CONFIRMAR[tipo](resultado.pago.id, datos);
    console.log(`[PAGOS PENDIENTES] Transacción ${tx.id} aprobada y registrada (pago ${resultado.pago.id}).`);
    return 'Aprobado';
  } catch (e) {
    console.error(`[PAGOS PENDIENTES] Transacción ${tx.id} aprobada pero no se pudo registrar:`, e.message);
    return 'Reembolsado';
  }
}

// Resuelve una transacción según lo que diga la pasarela. Devuelve el estado final, o null si no cambió.
async function resolver(tx) {
  if (!tx.referencia || enProceso.has(tx.id)) return null;
  const pasarela = obtenerPasarela();
  if (tx.proveedor !== pasarela.nombre) return null; // se cobró con otra pasarela configurada
  enProceso.add(tx.id);
  try {
    const remoto = await pasarela.consultarCargo(tx.referencia);
    if (!remoto.encontrado) return null;

    // Seguridad: la pasarela aprobó algo que el sistema dio por rechazado (p. ej. falló una cancelación)
    if (tx.estado === 'Rechazado') {
      if (remoto.estado !== 'Aprobado' || tx.pago_id) return null;
      await pasarela.reembolsar(tx.referencia);
      await marcar(tx.id, 'Reembolsado', 'Aprobado por la pasarela después de rechazado: reembolsado automáticamente');
      return 'Reembolsado';
    }
    if (tx.estado !== 'Pendiente') return null;

    if (remoto.estado === 'Pendiente') {
      const horas = (Date.now() - new Date(tx.creado_en).getTime()) / 36e5;
      if (horas < HORAS_MAXIMAS) return null;
      if (pasarela.cancelar) await pasarela.cancelar(tx.referencia);
      await marcar(tx.id, 'Rechazado', `No se aprobó en ${HORAS_MAXIMAS} horas: cancelado`);
      return 'Rechazado';
    }
    if (remoto.estado === 'Rechazado' || remoto.estado === 'Reembolsado') {
      await marcar(tx.id, remoto.estado, remoto.estado === 'Rechazado' ? 'La pasarela no aprobó el pago' : 'Reembolsado en la pasarela');
      return remoto.estado;
    }
    if (remoto.estado === 'Aprobado') return await registrarAprobado(tx, remoto);
    return null;
  } finally {
    enProceso.delete(tx.id);
  }
}

// Aviso de Mercado Pago (webhook). Formatos: ?type=payment&data.id=123 (actual) o ?topic=payment&id=123 (IPN).
// Con MP_WEBHOOK_SECRET configurado se exige la firma x-signature (clave del panel de Mercado Pago).
async function notificacionMercadoPago({ query = {}, body = {}, headers = {} }) {
  const tipo = String(query.type || query.topic || body.type || body.topic || '');
  const id = String(query['data.id'] || (body.data && body.data.id) || query.id || '');
  const secreto = (process.env.MP_WEBHOOK_SECRET || '').trim();
  if (secreto) {
    const valida = require('./pasarela/mercadopago').verificarFirma({
      firma: headers['x-signature'], requestId: headers['x-request-id'], dataId: query['data.id'] || id, secreto });
    if (!valida) throw new AppError('Firma de la notificación inválida.', 401);
  }
  if (tipo !== 'payment' || !/^[\w-]{1,100}$/.test(id)) return { ok: true, ignorado: true };

  const [[tx]] = await pool.query(
    "SELECT * FROM transacciones_pasarela WHERE referencia = ? AND estado IN ('Pendiente', 'Rechazado') ORDER BY id DESC LIMIT 1", [id]);
  if (!tx) return { ok: true, ignorado: true }; // no es nuestro o ya está resuelto
  return { ok: true, estado: await resolver(tx) };
}

// Revisión periódica (por si el aviso no llega: sin HTTPS público, servidor apagado, etc.)
async function revisarPendientes() {
  const [pendientes] = await pool.query("SELECT * FROM transacciones_pasarela WHERE estado = 'Pendiente' ORDER BY id LIMIT 50");
  let resueltos = 0;
  for (const tx of pendientes) {
    try { if (await resolver(tx)) resueltos++; } catch (e) { console.error(`[PAGOS PENDIENTES] No se pudo revisar la transacción ${tx.id}:`, e.message); }
  }
  if (resueltos) console.log(`[tareas] pagos en línea pendientes resueltos: ${resueltos}`);
  return resueltos;
}

module.exports = { resolver, notificacionMercadoPago, revisarPendientes };
