const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const sequelize = require('./config/database');
const { testConnection } = require('./config/db'); // Test SQL crudo viejo por ahora
const app = require('./app');

const PORT = process.env.PORT || 3000;

async function iniciarServidor() {
  try {
    // Probar conexión legacy mysql2
    await testConnection();
    
    // Autenticar conexión de Sequelize
    await sequelize.authenticate();
    console.log('Conexión a MySQL establecida correctamente vía Sequelize.');

    // Sincronizar modelos (No usamos alter o force en prod, pero asegura que estemos mapeados)
    // await sequelize.sync(); 

    require('./servidorHttp').iniciarServidorHttp(app, PORT, () => {
      console.log(`\n=============================================`);
      console.log(`🚀 SERVIDOR GIRL FIT V3.0 (Arquitectura Limpia)`);
      console.log(`📡 Corriendo en: http://localhost:${PORT}`);
      console.log(`=============================================\n`);
    });
  } catch (error) {
    console.error('Error fatal al iniciar el servidor:', error);
    process.exit(1);
  }
}

iniciarServidor();
