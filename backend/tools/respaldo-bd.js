// =============================================
// GIRL FIT - Respaldo de la base de datos
// =============================================
// Uso:  npm run respaldo           (desde la raíz o desde backend/)
// Lo ejecuta también la tarea programada de Windows (ver documentacion/GIRLFIT_Informe_General.docx).
// Genera backups/girlfit_db_AAAAMMDD_HHMM.sql, verifica que esté completo y conserva los últimos N.
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');
require('dotenv').config({ quiet: true, path: path.join(__dirname, '../.env') });

const DB = process.env.DB_NAME || 'girlfit_db';
const MYSQLDUMP = process.env.MYSQLDUMP_PATH || 'C:/xampp/mysql/bin/mysqldump.exe';
const DESTINO = path.resolve(process.env.BACKUP_DIR || path.join(__dirname, '../../backups'));
const CONSERVAR = parseInt(process.env.BACKUP_CONSERVAR, 10) || 14;
const PREFIJO = `${DB}_auto_`;

function marcaDeTiempo() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
}

function log(msg) {
  const linea = `[${new Date().toLocaleString('es-PE')}] ${msg}`;
  console.log(linea);
  try { fs.appendFileSync(path.join(DESTINO, 'respaldos.log'), linea + '\n'); } catch (e) { /* sin log en disco */ }
}

async function respaldar() {
  fs.mkdirSync(DESTINO, { recursive: true });
  if (!fs.existsSync(MYSQLDUMP)) throw new Error(`No se encontró mysqldump en ${MYSQLDUMP} (configura MYSQLDUMP_PATH en .env)`);

  // Se escribe en ".parcial" y solo al verificarlo pasa a ".sql": si el respaldo se corta (se apaga o
  // suspende la PC), no queda un .sql vacío que parezca bueno. Los ".parcial" de un corte anterior se anotan y borran.
  for (const f of fs.readdirSync(DESTINO).filter(f => f.startsWith(PREFIJO) && f.endsWith('.parcial'))) {
    fs.unlinkSync(path.join(DESTINO, f));
    log(`ERROR respaldo interrumpido ${f.replace('.parcial', '')} (se cortó antes de terminar; se descartó)`);
  }
  const final = path.join(DESTINO, `${PREFIJO}${marcaDeTiempo()}.sql`);
  const archivo = final + '.parcial';
  const args = [
    '-h', process.env.DB_HOST || 'localhost',
    '-P', String(process.env.DB_PORT || 3306),
    '-u', process.env.DB_USER || 'root',
    '--single-transaction', '--routines', '--default-character-set=utf8mb4',
    `--result-file=${archivo}`,
    DB
  ];
  // La contraseña va por variable de entorno, no en la línea de comandos (no queda visible en procesos)
  const env = { ...process.env, MYSQL_PWD: process.env.DB_PASSWORD || '' };

  await new Promise((resolve, reject) => {
    execFile(MYSQLDUMP, args, { env, windowsHide: true }, (err, stdout, stderr) => {
      if (err) return reject(new Error(stderr || err.message));
      resolve();
    });
  });

  // Un respaldo cortado no sirve: mysqldump escribe "Dump completed" solo al terminar bien
  const tam = fs.statSync(archivo).size;
  const fd = fs.openSync(archivo, 'r');
  const cola = Buffer.alloc(Math.min(200, tam));
  fs.readSync(fd, cola, 0, cola.length, Math.max(0, tam - cola.length));
  fs.closeSync(fd);
  if (!cola.toString().includes('Dump completed')) {
    fs.unlinkSync(archivo);
    throw new Error('El respaldo quedó incompleto y se descartó');
  }
  fs.renameSync(archivo, final);
  log(`OK ${path.basename(final)} (${(tam / 1024).toFixed(0)} KB)`);

  // Rotación: solo los automáticos; los respaldos manuales no se tocan
  const automaticos = fs.readdirSync(DESTINO).filter(f => f.startsWith(PREFIJO) && f.endsWith('.sql')).sort();
  for (const viejo of automaticos.slice(0, Math.max(0, automaticos.length - CONSERVAR))) {
    fs.unlinkSync(path.join(DESTINO, viejo));
    log(`Eliminado respaldo antiguo ${viejo}`);
  }
  return final;
}

if (require.main === module) {
  respaldar().catch(e => { log(`ERROR ${e.message}`); process.exit(1); });
}

module.exports = { respaldar };
