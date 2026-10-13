const { Sequelize } = require('sequelize');
const path = require('path');
require('dotenv').config({ quiet: true, path: path.join(__dirname, '../../.env') });

const sequelize = new Sequelize(
  process.env.DB_NAME,
  process.env.DB_USER,
  process.env.DB_PASSWORD,
  {
    host: process.env.DB_HOST,
    dialect: 'mysql',
    port: process.env.DB_PORT || 3306,
    // Misma zona horaria que MySQL (Perú, UTC-5). Sin esto Sequelize guarda en UTC
    // y DATE(fecha_pago) = CURDATE() falla para pagos hechos después de las 19:00.
    timezone: process.env.DB_TIMEZONE || '-05:00',
    logging: false, // Set to console.log to see SQL queries
    pool: {
      max: 10,
      min: 0,
      acquire: 30000,
      idle: 10000
    }
  }
);

module.exports = sequelize;
