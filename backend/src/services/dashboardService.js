const { pool } = require('../config/db');

class DashboardService {
  async getStats() {
    // 1. Usuarios activos
    const [activos] = await pool.execute('SELECT COUNT(*) as total FROM usuarios WHERE estado = "Activo"');
    
    // 2. Ingresos de hoy
    const [ingresosHoy] = await pool.execute('SELECT COALESCE(SUM(monto), 0) as total FROM pagos WHERE DATE(fecha_pago) = CURDATE() AND estado = "Pagado"');
    
    // 3. Perfiles creados
    const [clientes] = await pool.execute('SELECT COUNT(*) as total FROM clientes WHERE estado = "Activo"');
    
    // 4. Productos con bajo stock
    const [bajoStock] = await pool.execute('SELECT COUNT(*) as total FROM productos WHERE stock <= stock_minimo AND estado = "Activo"');

    // 5. Membresías activas
    // Membresías vendidas a clientes que siguen vigentes (la tabla "membresias" es solo el catálogo de planes)
    const [membresias] = await pool.execute('SELECT COUNT(*) as total FROM clientes_membresias WHERE estado = "Activa" AND fecha_vencimiento >= CURDATE()');

    // 6. Gráfico: Ingresos de la semana
    const [ingresosSemana] = await pool.execute(`
      SELECT DATE(fecha_pago) as fecha, SUM(monto) as total
      FROM pagos
      WHERE fecha_pago >= DATE_SUB(CURDATE(), INTERVAL 6 DAY) AND estado = 'Pagado'
      GROUP BY DATE(fecha_pago)
      ORDER BY fecha ASC
    `);

    // 8. Nuevos Clientes
    const [nuevosClientes] = await pool.execute(`
      SELECT id, nombre, fecha_registro, estado
      FROM clientes
      ORDER BY id DESC
      LIMIT 5
    `);

    // 7. Gráfico: Distribución de Perfiles
    const [distribucionPerfiles] = await pool.execute(`
      SELECT perfil, COUNT(*) as total
      FROM usuarios
      WHERE estado = 'Activo'
      GROUP BY perfil
    `);

    return {
      usuariosActivos: activos[0].total,
      ingresosHoy: ingresosHoy[0].total,
      clientesActivos: clientes[0].total,
      nuevosClientes: nuevosClientes,
      productosBajos: bajoStock[0].total,
      membresiasActivas: membresias[0].total,
      ingresosSemana: ingresosSemana,
      distribucionPerfiles: distribucionPerfiles
    };
  }
}
module.exports = new DashboardService();
