// =============================================
// Recrea la BD de pruebas `girlfit_test` desde documentacion/database.sql + datos ficticios.
// Se ejecuta solo antes de `npm test`. NUNCA toca girlfit_db.
// =============================================
const path = require('path');
const fs = require('fs');
require('dotenv').config({ quiet: true, path: path.join(__dirname, '../.env') });
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');

const BD_PRUEBA = 'girlfit_test';
const CREDENCIALES = {
  admin: { correo: 'admin@girlfit.test', password: 'Admin12345', perfil: 'Admin', nombre: 'Admin de Prueba' },
  recepcion: { correo: 'recepcion@girlfit.test', password: 'Recep12345', perfil: 'Recepcionista', nombre: 'Recepción de Prueba' }
};

async function preparar() {
  const esquema = fs.readFileSync(path.join(__dirname, '../../documentacion/database.sql'), 'utf8')
    .replace(/`girlfit_db`/g, `\`${BD_PRUEBA}\``)
    .replace(/\bgirlfit_db\b/g, BD_PRUEBA);
  if (/girlfit_db/.test(esquema)) throw new Error('El esquema de prueba todavía menciona girlfit_db: abortado');

  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    multipleStatements: true,
    charset: 'utf8mb4'
  });
  try {
    await conn.query(`DROP DATABASE IF EXISTS \`${BD_PRUEBA}\``);
    await conn.query(esquema);
    await conn.query(`USE \`${BD_PRUEBA}\``);

    for (const u of Object.values(CREDENCIALES)) {
      await conn.query(
        "INSERT INTO usuarios (nombre, correo, password_hash, perfil, estado) VALUES (?, ?, ?, ?, 'Activo')",
        [u.nombre, u.correo, await bcrypt.hash(u.password, 10), u.perfil]
      );
    }
    await conn.query(
      "INSERT INTO productos (nombre, presentacion, categoria, precio, stock, estado) VALUES ('Proteína de prueba', 'Pote', 'Suplementos', 50.00, 10, 'Activo')"
    );
    // Permisos fijos de la Recepcionista en las pruebas: no dependen de lo que se configure en el sistema real
    await conn.query("DELETE po FROM perfil_opciones po JOIN perfiles p ON p.id = po.perfil_id WHERE p.nombre = 'Recepcionista'");
    await conn.query(
      `INSERT INTO perfil_opciones (perfil_id, opcion_id)
       SELECT p.id, o.id FROM perfiles p JOIN opciones o ON o.ruta IN ('dashboard', 'inscripcion', 'asistencias', 'asistencia_live', 'configuracion')
       WHERE p.nombre = 'Recepcionista'`);
    // La base de pruebas nace de database.sql, que ya tiene todas las migraciones: se anotan como aplicadas
    await require('../src/config/migraciones').marcar(conn);
    const [[{ tablas }]] = await conn.query(`SELECT COUNT(*) tablas FROM information_schema.TABLES WHERE TABLE_SCHEMA = '${BD_PRUEBA}'`);
    console.log(`BD de prueba "${BD_PRUEBA}" lista: ${tablas} tablas, 2 usuarios y 1 producto de prueba.`);
  } finally {
    await conn.end();
  }
}

if (require.main === module) {
  preparar().catch(e => { console.error('No se pudo preparar la BD de prueba:', e.message); process.exit(1); });
}

module.exports = { preparar, CREDENCIALES, BD_PRUEBA };
