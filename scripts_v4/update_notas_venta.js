const mysql = require('mysql2/promise');

async function run() {
  const pool = mysql.createPool({
    host: 'localhost',
    user: 'root',
    database: 'girlfit_db'
  });

  try {
    // Actualizar todos los pagos con NV-XXXXXX basado en su ID para mantener la secuencia y compatibilidad futura
    const [result] = await pool.query("UPDATE pagos SET comprobante = CONCAT('NV-', LPAD(id, 6, '0'))");
    console.log(`Se actualizaron ${result.affectedRows} pagos correctamente.`);
  } catch (err) {
    console.error('Error al actualizar:', err.message);
  } finally {
    process.exit(0);
  }
}

run();
