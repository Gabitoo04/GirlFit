// =============================================
// GIRL FIT - Módulo de Conexión a MySQL (XAMPP)
// =============================================
const mysql = require('mysql2/promise');
require('dotenv').config({ quiet: true, path: require('path').join(__dirname, '../../.env') });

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

// La conexión se comprueba al arrancar en server.js
module.exports = { pool };

