// =============================================
// GIRL FIT - Módulo de Conexión a MySQL (XAMPP)
// =============================================
const mysql = require('mysql2/promise');
require('dotenv').config({ path: require('path').join(__dirname, '../../.env') });

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'girlfit_db',
  port: process.env.DB_PORT || 3306,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

// Verificar conexión al iniciar
async function testConnection() {
  try {
    const connection = await pool.getConnection();
    console.log('✅ Conectado a MySQL (XAMPP) - Base de datos:', process.env.DB_NAME || 'girlfit_db');
    connection.release();
    return true;
  } catch (error) {
    console.error('❌ Error al conectar a MySQL:', error.message);
    console.error('   Asegúrate de que XAMPP (MySQL) esté encendido y la BD "girlfit_db" exista.');
    return false;
  }
}

module.exports = { pool, testConnection };

