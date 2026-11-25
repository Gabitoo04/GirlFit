// =============================================
// GIRL FIT - Correos de confirmación (se envían en segundo plano: un fallo no afecta el pago)
// =============================================
const { pool } = require('../config/db');
const emailService = require('./emailService');

const soles = (n) => 'S/ ' + Number(n).toFixed(2);
const fecha = (s) => (s ? String(s).split('-').reverse().join('/') : '');
const enSegundoPlano = (nombre, fn) => setImmediate(() => fn().catch(e => console.error(`[correo] ${nombre}:`, e.message)));

// Renovación (en recepción o en la web): comprobante con la nueva vigencia
function renovacion(pagoId) {
  enSegundoPlano('renovación', async () => {
    const [[p]] = await pool.query(
      `SELECT p.comprobante, p.monto, COALESCE((SELECT GROUP_CONCAT(CONCAT(pp.metodo_pago, ' S/ ', FORMAT(pp.monto, 2)) ORDER BY pp.id SEPARATOR ' + ') FROM pagos_partes pp WHERE pp.pago_id = p.id), p.metodo_pago) AS metodo_pago, p.canal, c.nombre, c.correo, cm.tipo,
              DATE_FORMAT(cm.fecha_inicio, '%Y-%m-%d') AS inicio, DATE_FORMAT(cm.fecha_vencimiento, '%Y-%m-%d') AS vence,
              (SELECT referencia FROM transacciones_pasarela t WHERE t.pago_id = p.id ORDER BY t.id DESC LIMIT 1) AS referencia
       FROM pagos p JOIN clientes c ON c.id = p.cliente_id LEFT JOIN clientes_membresias cm ON cm.id = p.membresia_id WHERE p.id = ?`, [pagoId]);
    if (!p || !p.correo) return;
    await emailService.enviarComprobante({
      correo: p.correo, nombre: p.nombre, titulo: 'Membresía renovada',
      intro: 'Te confirmamos la renovación de tu membresía. ¡Gracias por seguir entrenando con nosotras!',
      filas: [['Membresía', p.tipo], ['Vigente desde', fecha(p.inicio)], ['Hasta', fecha(p.vence)], ['Monto', soles(p.monto)],
        ['Medio de pago', p.canal === 'En línea' ? `${p.metodo_pago} (en línea)` : p.metodo_pago], ['Comprobante', p.comprobante], ['Referencia', p.referencia]],
      nota: 'Guarda este correo como constancia de tu pago.'
    });
  });
}

// Pedido de la tienda web: qué compró y que lo recoja con su DNI
// envio: datos del delivery (si lo pidió a domicilio); con contraentrega paga al recibir
function pedidoWeb(pagoId, correo, envio = null) {
  enSegundoPlano('pedido web', async () => {
    const [[p]] = await pool.query(
      `SELECT p.comprobante, p.monto, p.metodo_pago, c.nombre,
              (SELECT GROUP_CONCAT(CONCAT(d.cantidad, ' × ', pr.nombre) SEPARATOR ', ') FROM ventas v JOIN ventas_detalle d ON d.venta_id = v.id JOIN productos pr ON pr.id = d.producto_id WHERE v.pago_id = p.id) AS productos,
              (SELECT referencia FROM transacciones_pasarela t WHERE t.pago_id = p.id ORDER BY t.id DESC LIMIT 1) AS referencia
       FROM pagos p JOIN clientes c ON c.id = p.cliente_id WHERE p.id = ?`, [pagoId]);
    if (!p) return;
    await emailService.enviarComprobante({
      correo, nombre: p.nombre, titulo: 'Pedido confirmado',
      intro: envio && envio.contraentrega ? 'Recibimos tu pedido. Ya lo estamos separando para ti.' : 'Recibimos el pago de tu pedido. Ya lo estamos separando para ti.',
      filas: [['Productos', p.productos],
        ...(envio ? [['Envío', envio.costo > 0 ? soles(envio.costo) : 'Gratis'], ['Entrega en', `${envio.direccion}, ${envio.distrito}`]] : []),
        [envio && envio.contraentrega ? 'Total a pagar al recibir' : 'Total pagado', soles(p.monto)],
        ['Medio de pago', envio && envio.contraentrega ? 'Contraentrega (efectivo, Yape, Plin o tarjeta)' : `${p.metodo_pago} (en línea)`],
        ...(envio && envio.contraentrega && envio.paga_con ? [['Pagas con', `${soles(envio.paga_con)} en efectivo · el repartidor lleva ${soles(Math.round((envio.paga_con - Number(p.monto)) * 100) / 100)} de vuelto`]] : []),
        ['Pedido', p.comprobante], ['Referencia', p.referencia]],
      nota: envio ? 'Sigue tu pedido en Mi cuenta: te avisamos cuando salga y cuando llegue.' : 'Recógelo en recepción presentando tu DNI.'
    });
  });
}

// Recordatorio de pedido sin recoger (lo envía la tarea programada)
async function recordatorioPedido({ correo, nombre, comprobante, productos, dias }) {
  return emailService.enviarComprobante({
    correo, nombre, titulo: 'Tu pedido te espera',
    intro: `Tu pedido está listo en recepción desde hace ${dias} día(s).`,
    filas: [['Pedido', comprobante], ['Productos', productos]],
    nota: 'Acércate con tu DNI para recogerlo. Si ya no lo quieres, avísanos y te devolvemos el pago.'
  });
}

module.exports = { renovacion, pedidoWeb, recordatorioPedido };
