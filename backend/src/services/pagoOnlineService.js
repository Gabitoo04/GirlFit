// =============================================
// GIRL FIT - Cobros en línea (pasarela)
// =============================================
// Orden seguro:
//   1. Se calcula el monto con el catálogo (nunca el del navegador).
//   2. Se cobra en la pasarela. Cada intento (aprobado o rechazado) queda en transacciones_pasarela.
//   3. Solo si el cobro se aprobó, se crea la membresía + pago (canal 'En línea').
//   4. Si el paso 3 falla (DNI duplicado, plan desactivado, BD caída...), se REEMBOLSA automáticamente.
// La clave de idempotencia (generada por el navegador en cada intento) evita cobrar dos veces el mismo envío.
const { pool } = require('../config/db');
const { Cliente, Membresia, Pago } = require('../models');
const { AppError } = require('../utils/errores');
const { obtenerPasarela } = require('./pasarela');
const renovacionService = require('./renovacionService');
const inscripcionService = require('./inscripcionService');

const enCurso = new Set(); // claves que se están cobrando en este momento (doble clic)

// Las pasarelas piden un correo del pagador; si la clienta no tiene, se usa uno interno identificable
const correoGenerico = (id) => `clienta${id}@girlfit.pe`;

function validarClave(clave) {
  clave = String(clave || '');
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(clave)) throw new AppError('Falta la clave del intento de pago. Recarga la página.');
  return clave;
}

// Si la clave ya se usó, devuelve el resultado anterior en vez de volver a cobrar
async function intentoPrevio(clave) {
  const [[tx]] = await pool.query('SELECT * FROM transacciones_pasarela WHERE clave_idempotencia = ?', [clave]);
  if (!tx) return null;
  if (tx.estado === 'Aprobado' && tx.pago_id) return tx;
  if (tx.estado === 'Rechazado') throw new AppError(tx.mensaje || 'Pago rechazado', 402, { codigo: tx.codigo_respuesta });
  throw new AppError('Este intento de pago ya fue procesado. Vuelve a abrir el formulario de pago.', 409);
}

async function guardarIntento(datos) {
  const [r] = await pool.query(
    `INSERT INTO transacciones_pasarela
       (proveedor, modo_prueba, clave_idempotencia, referencia, cliente_id, concepto, monto, metodo,
        tarjeta_marca, tarjeta_ultimos4, estado, codigo_respuesta, mensaje, creado_por)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [datos.proveedor, datos.modoPrueba ? 1 : 0, datos.clave, datos.referencia || null, datos.cliente_id || null,
      datos.concepto.slice(0, 200), datos.monto, datos.metodo, datos.marca || null, datos.ultimos4 || null,
      datos.estado, datos.codigo || null, (datos.mensaje || '').slice(0, 255) || null, datos.usuarioId || null]
  );
  return r.insertId;
}

// Cobra y ejecuta "registrar" (que crea membresía + pago). Devuelve { resultado, transaccion, repetido }.
async function cobrarYRegistrar({ clave, token, pago, email, monto, concepto, cliente_id, usuarioId }, registrar) {
  clave = validarClave(clave);
  if (!token) throw new AppError('Faltan los datos de pago.');

  const previo = await intentoPrevio(clave);
  if (previo) return { repetido: true, transaccion: previo };
  if (enCurso.has(clave)) throw new AppError('El pago ya se está procesando, espera un momento.', 409);
  enCurso.add(clave);

  try {
    const pasarela = obtenerPasarela();
    if (pasarela.esModoPrueba) await pasarela.esModoPrueba();
    const cargo = await pasarela.crearCargo({ token, monto, moneda: 'PEN', descripcion: concepto, idempotencia: clave, email, pago: pago || {} });
    const base = {
      proveedor: pasarela.nombre, modoPrueba: pasarela.modoPrueba, clave, referencia: cargo.referencia,
      cliente_id, concepto, monto, metodo: cargo.metodo || 'Tarjeta', marca: cargo.marca, ultimos4: cargo.ultimos4,
      codigo: cargo.codigo, mensaje: cargo.mensaje, usuarioId
    };

    if (!cargo.aprobado) {
      const id = await guardarIntento({ ...base, estado: 'Rechazado' });
      throw new AppError(cargo.mensaje || 'Pago rechazado', 402, { codigo: cargo.codigo, transaccion_id: id, rechazado: true });
    }

    const txId = await guardarIntento({ ...base, estado: 'Aprobado' });
    let resultado;
    try {
      resultado = await registrar(cargo.metodo);
    } catch (err) {
      // Ya se cobró pero no se pudo registrar: devolver el dinero
      let reembolsado = false;
      try {
        await pasarela.reembolsar(cargo.referencia);
        reembolsado = true;
        await pool.query(
          `UPDATE transacciones_pasarela SET estado = 'Reembolsado', reembolsado_en = NOW(), mensaje = ? WHERE id = ?`,
          [('Reembolso automático: ' + (err.message || 'error al registrar')).slice(0, 255), txId]);
      } catch (e) {
        console.error(`[PASARELA] ¡No se pudo reembolsar el cargo ${cargo.referencia} (transacción ${txId})! Revisar manualmente:`, e.message);
      }
      if (err instanceof AppError || (Number.isInteger(err.status) && err.status < 500)) {
        err.message += reembolsado ? ' El cobro fue reembolsado automáticamente.' : ' ATENCIÓN: el cobro no pudo reembolsarse, revisa Auditoría.';
        err.extra = { ...(err.extra || {}), reembolsado, transaccion_id: txId };
        throw err;
      }
      console.error('[PASARELA] Error al registrar tras el cobro:', err);
      throw new AppError(reembolsado
        ? 'No se pudo registrar el pago; el cobro fue reembolsado automáticamente.'
        : 'No se pudo registrar el pago y el reembolso falló: revisa Auditoría.', 500, { reembolsado, transaccion_id: txId });
    }

    await pool.query('UPDATE transacciones_pasarela SET pago_id = ?, cliente_id = ? WHERE id = ?',
      [resultado.pago.id, resultado.pago.cliente_id, txId]);
    const [[transaccion]] = await pool.query('SELECT * FROM transacciones_pasarela WHERE id = ?', [txId]);
    return { repetido: false, resultado, transaccion };
  } finally {
    enCurso.delete(clave);
  }
}

// Renovación pagada en línea
async function renovar({ cliente_id, plan_id, token, clave, pago }, usuarioId) {
  const { cliente, plan } = await renovacionService.calcular(cliente_id, plan_id);
  return cobrarYRegistrar(
    { clave, token, pago, email: cliente.correo || correoGenerico(cliente.id), monto: Number(plan.precio), concepto: `Renovación - ${plan.nombre} (${cliente.nombre})`, cliente_id: cliente.id, usuarioId },
    (metodo) => renovacionService.renovar({ cliente_id: cliente.id, plan_id: plan.id, metodo_pago: metodo }, usuarioId, { canal: 'En línea' })
  );
}

// Inscripción pagada en línea (los datos de la clienta son los mismos que la presencial)
async function inscribir(data, usuarioId, ip = null) {
  const { token, clave, pago } = data;
  const documento = String(data.documento || '').trim();
  if (!documento) throw new AppError('El DNI es obligatorio.');
  const plan = await Membresia.findOne({ where: { nombre: data.membresia_tipo, estado: 'Activo' } });
  if (!plan) throw new AppError('El plan de membresía seleccionado no existe o está inactivo.');
  // Validación previa (evita cobrar para luego reembolsar en el caso más común)
  const activa = await Cliente.findOne({ where: { documento, estado: 'Activo' } });
  if (activa) throw new AppError('El DNI o Correo ingresado ya pertenece a un cliente activo en el sistema.');
  const hayBiometria = (Array.isArray(data.patrones_faciales) && data.patrones_faciales.length > 0) || data.huella_capturada;
  if (hayBiometria) require('./consentimientoService').validarDatos(data, documento);

  return cobrarYRegistrar(
    { clave, token, pago, email: String(data.correo || '').trim() || correoGenerico(documento), monto: Number(plan.precio), concepto: `Inscripción - ${plan.nombre} (${String(data.nombre || '').trim() || documento})`, usuarioId },
    (metodo) => inscripcionService.procesarInscripcionCompleta({ ...data, metodo_pago: metodo }, usuarioId, { canal: 'En línea', ip })
  );
}

// Venta de tienda pagada en línea (si el stock se agota entre el cobro y el registro, se reembolsa)
async function vender({ cliente_id, carrito, token, clave, pago }, usuarioId) {
  const ventaService = require('./ventaService');
  const total = await ventaService.calcularTotal(cliente_id, carrito);
  const cliente = await Cliente.findByPk(cliente_id);
  if (!cliente || cliente.estado !== 'Activo') throw new AppError('La clienta no existe o no está activa.', 404);
  const unidades = carrito.reduce((s, x) => s + (parseInt(x.cantidad, 10) || 0), 0);
  return cobrarYRegistrar(
    { clave, token, pago, email: cliente.correo || correoGenerico(cliente.id), monto: total, concepto: `Compra tienda (${unidades} unid.) · ${cliente.nombre}`, cliente_id: cliente.id, usuarioId },
    async (metodo) => {
      const r = await ventaService.procesarVenta(cliente.id, carrito, metodo, null, usuarioId, { canal: 'En línea' });
      return { pago: { id: r.pagoId, cliente_id: cliente.id }, venta: r };
    }
  );
}

// Anulación de un pago en línea: devuelve el dinero en la pasarela (se llama dentro de la transacción de anular)
async function reembolsarPago(pago, transaction) {
  if (pago.canal !== 'En línea') return null;
  const [tx] = await Pago.sequelize.query(
    "SELECT * FROM transacciones_pasarela WHERE pago_id = ? AND estado = 'Aprobado' ORDER BY id DESC LIMIT 1",
    { replacements: [pago.id], type: 'SELECT', transaction });
  if (!tx) return null;
  await obtenerPasarela().reembolsar(tx.referencia);
  await Pago.sequelize.query(
    "UPDATE transacciones_pasarela SET estado = 'Reembolsado', reembolsado_en = NOW() WHERE id = ?",
    { replacements: [tx.id], transaction });
  return { transaccion_id: tx.id, referencia: tx.referencia, monto: Number(tx.monto) };
}

// Auditoría: compara lo registrado en el sistema con lo que dice la pasarela
async function verificarPago(pagoId) {
  const [[pago]] = await pool.query('SELECT id, monto, estado, canal, comprobante FROM pagos WHERE id = ?', [pagoId]);
  if (!pago) throw new AppError('Pago no encontrado.', 404);
  if (pago.canal !== 'En línea') return { aplica: false, mensaje: 'Pago presencial: no pasó por la pasarela.' };

  const [[tx]] = await pool.query('SELECT * FROM transacciones_pasarela WHERE pago_id = ? ORDER BY id DESC LIMIT 1', [pagoId]);
  if (!tx) return { aplica: true, coincide: false, problemas: ['No hay transacción de pasarela asociada a este pago.'] };

  const remoto = await obtenerPasarela().consultarCargo(tx.referencia);
  const problemas = [];
  if (!remoto.encontrado) problemas.push('La pasarela no reconoce el cargo.');
  else {
    if (remoto.monto !== undefined && Math.abs(Number(remoto.monto) - Number(pago.monto)) > 0.001) problemas.push(`Monto distinto: sistema S/ ${pago.monto}, pasarela S/ ${remoto.monto}.`);
    const esperado = pago.estado === 'Cancelado' ? 'Reembolsado' : 'Aprobado';
    if (remoto.estado !== esperado) problemas.push(`Estado distinto: en el sistema el pago está ${pago.estado === 'Cancelado' ? 'anulado' : pago.estado.toLowerCase()}, en la pasarela figura ${remoto.estado}.`);
  }
  return {
    aplica: true, coincide: problemas.length === 0, problemas,
    sistema: { comprobante: pago.comprobante, monto: Number(pago.monto), estado: pago.estado },
    pasarela: { proveedor: tx.proveedor, modo_prueba: !!tx.modo_prueba, referencia: tx.referencia, ...remoto }
  };
}

module.exports = { renovar, inscribir, vender, reembolsarPago, verificarPago, cobrarYRegistrar };
