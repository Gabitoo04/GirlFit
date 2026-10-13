// =============================================
// GIRL FIT - Punto de arranque del servidor
// =============================================
// Uso: npm start / npm run dev (raíz o backend/). Ver backend/.env.example para la configuración.
const path = require('path');
require('dotenv').config({ quiet: true, path: path.join(__dirname, '../.env') });

const PORT = process.env.PORT || 3000;

async function iniciarServidor() {
  let app, sequelize, pool;
  try {
    app = require('./app'); // falla aquí si el .env está incompleto (dice qué falta)
    sequelize = require('./config/database');
    ({ pool } = require('./config/db'));
  } catch (error) {
    console.error(`\n❌ ${error.message}\n`);
    process.exit(1);
  }

  try {
    const conn = await pool.getConnection();
    conn.release();
    await sequelize.authenticate();
    console.log(`✅ Conectado a MySQL - Base de datos: ${process.env.DB_NAME}`);
  } catch (error) {
    console.error(`\n❌ No se pudo conectar a MySQL (${error.code || error.message}).`);
    console.error('   Verifica que XAMPP (MySQL) esté encendido y que la base de datos exista.\n');
    process.exit(1);
  }

  const avisos = app.get('avisosEnv') || [];
  if (avisos.length) console.warn('⚠️  Funciones opcionales desactivadas:\n' + avisos.join('\n'));

  require('./servidorHttp').iniciarServidorHttp(app, PORT, () => {
    console.log(`\n=============================================`);
    console.log(`🚀 SERVIDOR GIRL FIT`);
    console.log(`📡 Corriendo en: http://localhost:${PORT}`);
    console.log(`=============================================\n`);
  });
}

// Errores que escapan a todo manejo: quedan registrados antes de que el proceso se detenga
const { registrarError } = require('./utils/registroErrores');
process.on('unhandledRejection', (motivo) => registrarError('promesa sin manejar', motivo));
process.on('uncaughtException', (error) => {
  registrarError('error no capturado (el servidor se detiene)', error);
  process.exit(1);
});

iniciarServidor();
