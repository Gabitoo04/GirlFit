const { pool } = require('../config/db');
const { PAGOS_POR_METODO } = require('../utils/pagoPartes');

const redondear = (n) => Math.round(Number(n || 0) * 100) / 100;
const HORA_INICIO = 6; // el gráfico del día va de 6 a 22 h
const HORA_FIN = 22;

// Pagos de hoy (desde las 0 h hasta ahora) y de ayer hasta la misma hora, para comparar "frente a ayer a esta hora"
const HOY = 'fecha_pago >= CURDATE() AND fecha_pago <= NOW()';
const AYER_A_ESTA_HORA = 'fecha_pago >= CURDATE() - INTERVAL 1 DAY AND fecha_pago <= NOW() - INTERVAL 1 DAY';

// Números de las tarjetas y del gráfico del Dashboard (solo lo que la pantalla muestra)
class DashboardService {
  async getStats() {
    const [[activos], [ingresosHoy], [clientes], [bajoStock], [ingresosSemana], [nuevosClientes]] = await Promise.all([
      pool.execute('SELECT COUNT(*) as total FROM usuarios WHERE estado = "Activo"'),
      pool.execute('SELECT COALESCE(SUM(monto), 0) as total FROM pagos WHERE fecha_pago >= CURDATE() AND fecha_pago < CURDATE() + INTERVAL 1 DAY AND estado = "Pagado"'),
      pool.execute('SELECT COUNT(*) as total FROM clientes WHERE estado = "Activo"'),
      pool.execute('SELECT COUNT(*) as total FROM productos WHERE stock <= stock_minimo AND estado = "Activo"'),
      // Gráfico: ingresos de los últimos 7 días
      pool.execute(`
        SELECT DATE(fecha_pago) as fecha, SUM(monto) as total
        FROM pagos
        WHERE fecha_pago >= DATE_SUB(CURDATE(), INTERVAL 6 DAY) AND estado = 'Pagado'
        GROUP BY DATE(fecha_pago)
        ORDER BY fecha ASC
      `),
      pool.execute('SELECT id, nombre, fecha_registro, estado FROM clientes ORDER BY id DESC LIMIT 5')
    ]);

    return {
      usuariosActivos: activos[0].total,
      ingresosHoy: ingresosHoy[0].total,
      clientesActivos: clientes[0].total,
      productosBajos: bajoStock[0].total,
      ingresosSemana,
      nuevosClientes
    };
  }

  // Resumen del día del Dashboard nuevo: hoy frente a ayer a la misma hora.
  // Solo cuentan los pagos 'Pagado' (los anulados y los pendientes de cobro no son ingresos).
  async resumen() {
    const [[ingresos], [porHora], [membresias], [tienda], [asistencias], [porMetodo], [ultimas], [[ahora]]] = await Promise.all([
      pool.query(`SELECT COALESCE(SUM(IF(${HOY}, monto, 0)), 0) hoy, COALESCE(SUM(IF(${AYER_A_ESTA_HORA}, monto, 0)), 0) ayer
        FROM pagos WHERE estado = 'Pagado' AND fecha_pago >= CURDATE() - INTERVAL 1 DAY`),
      pool.query(`SELECT DATE(fecha_pago) = CURDATE() AS es_hoy, HOUR(fecha_pago) hora, SUM(monto) total
        FROM pagos WHERE estado = 'Pagado' AND fecha_pago >= CURDATE() - INTERVAL 1 DAY AND fecha_pago <= NOW()
        GROUP BY es_hoy, hora`),
      // Socias con una membresía activa y vigente hoy (una socia cuenta una vez aunque tenga dos)
      pool.query(`SELECT COUNT(DISTINCT cm.cliente_id) total FROM clientes_membresias cm JOIN clientes c ON c.id = cm.cliente_id
        WHERE cm.estado = 'Activa' AND cm.fecha_inicio <= CURDATE() AND cm.fecha_vencimiento >= CURDATE() AND c.estado = 'Activo'`),
      // Ventas de la tienda (recepción, web y delivery) que no se anularon
      pool.query(`SELECT COALESCE(SUM(IF(${HOY.replace(/fecha_pago/g, 'v.fecha_venta')}, 1, 0)), 0) hoy,
          COALESCE(SUM(IF(${AYER_A_ESTA_HORA.replace(/fecha_pago/g, 'v.fecha_venta')}, 1, 0)), 0) ayer
        FROM ventas v LEFT JOIN pagos p ON p.id = v.pago_id
        WHERE v.fecha_venta >= CURDATE() - INTERVAL 1 DAY AND (p.id IS NULL OR p.estado <> 'Cancelado')`),
      pool.query(`SELECT COALESCE(SUM(IF(fecha_hora >= CURDATE(), 1, 0)), 0) hoy,
          COALESCE(SUM(IF(fecha_hora < CURDATE() AND fecha_hora <= NOW() - INTERVAL 1 DAY, 1, 0)), 0) ayer
        FROM asistencias WHERE estado = 'Ingreso Exitoso' AND fecha_hora >= CURDATE() - INTERVAL 1 DAY`),
      // Lo cobrado hoy por método: un pago en partes suma cada parte en su método
      pool.query(`SELECT p.metodo_pago metodo, SUM(p.monto) total FROM ${PAGOS_POR_METODO} p
        WHERE p.estado = 'Pagado' AND p.fecha_pago >= CURDATE() GROUP BY p.metodo_pago ORDER BY total DESC`),
      pool.query(`SELECT p.id, p.concepto, p.monto, p.metodo_pago, p.fecha_pago, c.nombre AS clienta,
          CASE WHEN v.tipo_entrega = 'Delivery' THEN 'delivery' WHEN v.id IS NOT NULL THEN 'tienda'
               WHEN p.membresia_id IS NOT NULL THEN 'membresia' ELSE 'otro' END AS tipo
        FROM pagos p LEFT JOIN clientes c ON c.id = p.cliente_id LEFT JOIN ventas v ON v.pago_id = p.id
        WHERE p.estado = 'Pagado' ORDER BY p.fecha_pago DESC, p.id DESC LIMIT 5`),
      pool.query('SELECT HOUR(NOW()) hora')
    ]);

    // Ingresos acumulados por hora (de 6 a 22 h). Lo cobrado antes de las 6 entra en la primera hora.
    // Hoy llega solo hasta la hora actual (null después) para que la línea no siga hacia adelante.
    const horas = [];
    for (let h = HORA_INICIO; h <= HORA_FIN; h++) horas.push(h);
    const acumulado = (esHoy) => {
      let suma = 0;
      return horas.map(h => {
        porHora.filter(r => Number(r.es_hoy) === (esHoy ? 1 : 0) && (h === HORA_INICIO ? r.hora <= h : r.hora === h))
          .forEach(r => { suma += Number(r.total); });
        return esHoy && h > ahora.hora ? null : redondear(suma);
      });
    };

    const numero = (fila) => ({ hoy: Number(fila[0].hoy), ayer: Number(fila[0].ayer) });
    return {
      ingresos: { hoy: redondear(ingresos[0].hoy), ayer: redondear(ingresos[0].ayer) },
      porHora: { horas, hoy: acumulado(true), ayer: acumulado(false) },
      membresiasActivas: Number(membresias[0].total),
      ventasTienda: numero(tienda),
      asistencias: numero(asistencias),
      porMetodo: porMetodo.map(m => ({ metodo: m.metodo, total: redondear(m.total) })),
      ultimasVentas: ultimas.map(u => ({ id: u.id, concepto: u.concepto, clienta: u.clienta, monto: redondear(u.monto),
        metodo: u.metodo_pago, fecha: u.fecha_pago, tipo: u.tipo }))
    };
  }
}
module.exports = new DashboardService();
