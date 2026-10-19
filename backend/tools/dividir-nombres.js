// Separa en nombres y apellidos el nombre de las clientas escrito a mano (las validadas con RENIEC ya vienen
// exactas). Uso: npm run dividir-nombres            (base del .env)
//            npm run dividir-nombres -- girlfit_test
require('dotenv').config({ quiet: true, path: require('path').join(__dirname, '../.env') });
const mysql = require('mysql2/promise');
const { dividirNombre } = require('../src/utils/validar');

(async () => {
  const bd = process.argv[2] || process.env.DB_NAME;
  const c = await mysql.createConnection({ host: process.env.DB_HOST || 'localhost', user: process.env.DB_USER, password: process.env.DB_PASSWORD || '', database: bd, charset: 'utf8mb4' });
  const [filas] = await c.query('SELECT id, nombre, nombres, apellidos FROM clientes WHERE nombre_verificado = 0');
  let cambios = 0;
  for (const f of filas) {
    const d = dividirNombre(f.nombre);
    if (d.nombres !== f.nombres || d.apellidos !== f.apellidos) {
      await c.query('UPDATE clientes SET nombres = ?, apellidos = ? WHERE id = ?', [d.nombres, d.apellidos, f.id]);
      cambios++;
    }
  }
  console.log(`${bd}: ${filas.length} clientas revisadas, ${cambios} corregidas`);
  await c.end();
})().catch(e => { console.error(e.message); process.exit(1); });
