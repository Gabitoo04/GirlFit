const { pool } = require('../config/db');

// Números de las tarjetas y del gráfico del Dashboard (solo lo que la pantalla muestra)
class DashboardService {
  async getStats() {
    const [[activos], [ingresosHoy], [clientes], [bajoStock], [ingresosSemana], [nuevosClientes]] = await Promise.all([
      pool.execute('SELECT COUNT(*) as total FROM usuarios WHERE estado = "Activo"'),
      pool.execute('SELECT COALESCE(SUM(monto), 0) as total FROM pagos WHERE DATE(fecha_pago) = CURDATE() AND estado = "Pagado"'),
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
}
module.exports = new DashboardService();
