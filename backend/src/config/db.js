// =============================================
// GIRL FIT - Módulo de Conexión a MySQL (XAMPP)
// =============================================
// Dos formas de llegar a la base, con una regla:
//   - Sequelize (config/database.js + models/): altas, bajas, cambios y búsquedas simples de una tabla
//     (clientes, membresías, pagos, productos, perfiles...). Valida tipos y arma el SQL solo.
//   - Este pool (mysql2, SQL escrito a mano y siempre con ?): reportes, caja, auditoría, sumas y consultas con
//     varios JOIN, donde el SQL directo es más claro y más rápido. También lo usan las sesiones.
// Ambos protegen de la inyección SQL: los valores nunca se pegan en el texto de la consulta.
const mysql = require('mysql2/promise');
require('dotenv').config({ quiet: true, path: require('path').join(__dirname, '../../.env') });

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'girlfit_db',
  port: process.env.DB_PORT || 3306,
  waitForConnections: true,
  connectionLimit: 15, // incluye las sesiones (antes tenían su propio grupo de 10)
  queueLimit: 0
});

// La conexión se comprueba al arrancar en server.js
module.exports = { pool };

