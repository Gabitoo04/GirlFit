// =============================================
// GIRL FIT - Aplicar las migraciones pendientes de la base de datos
// =============================================
// Uso (desde la raíz o desde backend/):
//   npm run migrar                       -> respaldo con mysqldump y aplica las pendientes en DB_NAME, en orden
//   npm run migrar -- --estado           -> solo muestra cuáles están aplicadas y cuáles faltan
//   npm run migrar -- --marcar-aplicadas -> anota TODAS como aplicadas sin correrlas (solo para una base que
//                                           ya tiene esos cambios, por ejemplo al empezar a usar este registro)
//   --bd=girlfit_test                    -> en otra base (por defecto, la del .env)
// Si una migración falla, se detiene ahí: las anteriores quedan anotadas y el respaldo sirve para volver atrás.
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');
require('dotenv').config({ quiet: true, path: path.join(__dirname, '../.env') });
const mysql = require('mysql2/promise');
const migraciones = require('../src/config/migraciones');

const args = process.argv.slice(2);
const opcion = (n) => args.includes(n);
const BD = (args.find(a => a.startsWith('--bd=')) || '').slice(5) || process.env.DB_NAME;
const MYSQLDUMP = process.env.MYSQLDUMP_PATH || 'C:/xampp/mysql/bin/mysqldump.exe';
const RESPALDOS = path.resolve(process.env.BACKUP_DIR || path.join(__dirname, '../../backups'));

function respaldar() {
  const d = new Date(), p = (n) => String(n).padStart(2, '0');
  const archivo = path.join(RESPALDOS, `${BD}_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}_antes_migrar.sql`);
  fs.mkdirSync(RESPALDOS, { recursive: true });
  const sql = execFileSync(MYSQLDUMP, ['-h', process.env.DB_HOST || 'localhost', '-P', String(process.env.DB_PORT || 3306), '-u', process.env.DB_USER || 'root',
    ...(process.env.DB_PASSWORD ? [`-p${process.env.DB_PASSWORD}`] : []), '--default-character-set=utf8mb4', '--routines', BD], { maxBuffer: 1024 * 1024 * 1024 });
  if (!/Dump completed/.test(sql.toString('utf8').slice(-300))) throw new Error('el respaldo quedó incompleto');
  fs.writeFileSync(archivo, sql);
  return archivo;
}

(async () => {
  if (!BD) throw new Error('Falta DB_NAME en backend/.env (o --bd=nombre)');
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost', port: process.env.DB_PORT || 3306, user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '', database: BD, multipleStatements: true, charset: 'utf8mb4'
  });
  try {
    const e = await migraciones.estado(conn);
    console.log(`Base: ${BD} · ${e.aplicadas.length} aplicadas · ${e.pendientes.length} pendientes`);
    if (e.cambiadas.length) console.warn(`⚠️  Cambiaron después de aplicarse (no se vuelven a correr): ${e.cambiadas.join(', ')}`);

    if (opcion('--marcar-aplicadas')) {
      await migraciones.marcar(conn, e.pendientes);
      console.log(`✅ ${e.pendientes.length} anotadas como aplicadas (no se corrió ninguna).`);
      return;
    }
    if (opcion('--estado') || e.pendientes.length === 0) {
      e.pendientes.forEach(a => console.log(`   pendiente: ${a}`));
      if (!e.iniciado) console.log('   El registro aún no empezó. Si esta base ya tiene todos los cambios: npm run migrar -- --marcar-aplicadas');
      if (e.pendientes.length === 0) console.log('✅ Todo al día.');
      return;
    }
    if (!e.iniciado) {
      throw new Error('Esta base todavía no tiene el registro de migraciones. Si ya tiene todos los cambios, primero:\n   npm run migrar -- --marcar-aplicadas');
    }
    const respaldo = respaldar();
    console.log(`💾 Respaldo: ${respaldo}`);
    for (const archivo of e.pendientes) {
      process.stdout.write(`   aplicando ${archivo} ... `);
      await migraciones.aplicar(conn, archivo);
      console.log('ok');
    }
    console.log('✅ Migraciones aplicadas. Recuerda actualizar documentacion/database.sql con los mismos cambios.');
  } finally {
    await conn.end();
  }
})().catch(e => { console.error(`\n❌ ${e.message}`); process.exit(1); });
