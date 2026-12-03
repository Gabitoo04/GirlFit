// =============================================
// GIRL FIT - Respaldo de la base de datos
// =============================================
// Uso:  npm run respaldo           (desde la raíz o desde backend/)
// Lo ejecuta también la tarea programada de Windows (ver documentacion/GIRLFIT_Informe_General.docx).
// Genera backups/girlfit_db_AAAAMMDD_HHMM.sql, verifica que esté completo y conserva los últimos N.
const path = require('path');
const fs = require('fs');
const { execFile, spawn } = require('child_process');
require('dotenv').config({ quiet: true, path: path.join(__dirname, '../.env') });

const DB = process.env.DB_NAME || 'girlfit_db';
const MYSQLDUMP = process.env.MYSQLDUMP_PATH || 'C:/xampp/mysql/bin/mysqldump.exe';
const DESTINO = path.resolve(process.env.BACKUP_DIR || path.join(__dirname, '../../backups'));
// "--actualizacion" (lo usa deploy/actualizar.sh): respaldo antes de cada actualización, con su propio nombre y su
// propio límite. Si compartieran nombre, un día con muchas actualizaciones desplazaba a los respaldos de cada noche
// (el 30/11 hubo 8 en una tarde y solo quedaban 4 días de historia).
const ACTUALIZACION = process.argv.includes('--actualizacion');
const CONSERVAR = ACTUALIZACION ? 10 : (parseInt(process.env.BACKUP_CONSERVAR, 10) || 14);
const PREFIJO = ACTUALIZACION ? `${DB}_actualizacion_` : `${DB}_auto_`;
// Copia fuera de la laptop (opcional): carpeta de Google Drive para escritorio o una USB.
// Ej.: BACKUP_COPIA_DIR=G:\Mi unidad\GIRLFIT_respaldos   (vacío = no se copia, todo sigue igual)
const COPIA = process.env.BACKUP_COPIA_DIR ? path.resolve(process.env.BACKUP_COPIA_DIR) : '';
// Ventana de aviso de Windows cuando algo falla (BACKUP_AVISOS=0 para desactivarla)
const AVISOS = process.env.BACKUP_AVISOS !== '0';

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

// Ventana de aviso de Windows (no bloquea: el respaldo termina y la ventana queda hasta que la cierren).
// El texto va por variable de entorno para que comillas o tildes no rompan el comando.
function avisar(msg) {
  if (!AVISOS || process.platform !== 'win32') return;
  try {
    const script = "Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show($env:GIRLFIT_AVISO, 'GIRL FIT - Respaldo', 'OK', 'Warning') | Out-Null";
    spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script], {
      detached: true, stdio: 'ignore', env: { ...process.env, GIRLFIT_AVISO: msg }
    }).unref();
  } catch (e) { /* sin aviso: el error ya quedó en respaldos.log */ }
}

// Copia el respaldo a BACKUP_COPIA_DIR. Si falla (USB desconectada, Drive sin sesión), el respaldo
// local sigue siendo válido: solo se anota el error y se avisa.
function copiarFuera(final, fin = '.sql') {
  try {
    fs.mkdirSync(COPIA, { recursive: true });
    const destino = path.join(COPIA, path.basename(final));
    fs.copyFileSync(final, destino + '.parcial');
    if (fs.statSync(destino + '.parcial').size !== fs.statSync(final).size) {
      fs.unlinkSync(destino + '.parcial');
      throw new Error('la copia quedó incompleta');
    }
    fs.renameSync(destino + '.parcial', destino);
    log(`OK copia externa en ${COPIA}`);
    const copias = fs.readdirSync(COPIA).filter(f => f.startsWith(PREFIJO) && f.endsWith(fin)).sort();
    for (const vieja of copias.slice(0, Math.max(0, copias.length - CONSERVAR))) {
      fs.unlinkSync(path.join(COPIA, vieja));
    }
    return true;
  } catch (e) {
    log(`ERROR copia externa en ${COPIA}: ${e.message}`);
    avisar(`El respaldo se guardó en la laptop, pero NO se pudo copiar a:\n${COPIA}\n\nMotivo: ${e.message}\n\nRevisa que la USB esté conectada o que Google Drive tenga la sesión iniciada.`);
    return false;
  }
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
  rotar('.sql');
  if (COPIA) copiarFuera(final);
  // Cada noche, también los archivos del sistema (las actualizaciones solo necesitan la base)
  if (!ACTUALIZACION) {
    try {
      const comprimido = await respaldarArchivos(final.replace(/\.sql$/, '_archivos.tar.gz'));
      rotar('_archivos.tar.gz');
      if (COPIA && comprimido) copiarFuera(comprimido, '_archivos.tar.gz');
    } catch (e) {
      log(`ERROR archivos del sistema: ${e.message}`);
      avisar(`El respaldo de la base salió bien, pero NO el de los archivos (configuración, logos, fotos, comprobantes).\n\nMotivo: ${e.message}`);
    }
  }
  return final;
}

// ---------- Archivos del sistema que no están en la base ----------
// Configuración del gimnasio (config_web.json: razón social, RUC, contacto, logo en uso...), logos, videos del inicio,
// fotos de progreso y comprobantes de Yape (la prueba de esos pagos). Sin esto, perder el servidor perdía todo eso.
// Para recuperarlos: tar -xzf <archivo> en una carpeta y copiar cada una a su lugar.
const RAIZ = path.join(__dirname, '../..');
function archivosDelSistema() {
  const e = process.env;
  return [
    e.CONFIG_WEB_FILE || path.join(RAIZ, 'backend/src/config/config_web.json'),
    e.LOGOS_IMG_DIR || path.join(RAIZ, 'frontend/compartido/img'),
    e.VIDEOS_INICIO_DIR || path.join(RAIZ, 'frontend/web/assets/videos'),
    e.FOTOS_PROGRESO_DIR || path.join(RAIZ, 'backend/datos-privados/fotos-progreso'),
    e.COMPROBANTES_YAPE_DIR || path.join(RAIZ, 'backend/datos-privados/comprobantes-yape')
  ].map(r => path.resolve(r)).filter(r => fs.existsSync(r));
}

// tar viene con Windows 10+ y Linux. En Windows se usa el del sistema (el de Git no entiende "C:\...").
const TAR = process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:/Windows', 'System32/tar.exe') : 'tar';
const correr = (programa, args) => new Promise((resolve, reject) => execFile(programa, args, { windowsHide: true, maxBuffer: 64 * 1024 * 1024 },
  (err, stdout, stderr) => (err ? reject(new Error(stderr || err.message)) : resolve(stdout))));

async function respaldarArchivos(destino) {
  const rutas = archivosDelSistema();
  if (!rutas.length) return null;
  const args = ['-czf', destino + '.parcial'];
  for (const r of rutas) args.push('-C', path.dirname(r), path.basename(r));
  await correr(TAR, args);
  const lista = await correr(TAR, ['-tzf', destino + '.parcial']); // se puede leer entero
  if (!lista.trim()) { fs.unlinkSync(destino + '.parcial'); throw new Error('el comprimido quedó vacío'); }
  fs.renameSync(destino + '.parcial', destino);
  log(`OK ${path.basename(destino)} (${(fs.statSync(destino).size / 1024).toFixed(0)} KB, ${lista.trim().split('\n').length} archivos)`);
  return destino;
}

function rotar(fin) {
  const todos = fs.readdirSync(DESTINO).filter(f => f.startsWith(PREFIJO) && f.endsWith(fin)).sort();
  for (const viejo of todos.slice(0, Math.max(0, todos.length - CONSERVAR))) {
    fs.unlinkSync(path.join(DESTINO, viejo));
    log(`Eliminado respaldo antiguo ${viejo}`);
  }
}

if (require.main === module) {
  respaldar().catch(e => {
    log(`ERROR ${e.message}`);
    avisar(`El respaldo automático de la base de datos FALLÓ.\n\nMotivo: ${e.message}\n\nRevisa que MySQL esté encendido y vuelve a intentarlo con "npm run respaldo".`);
    process.exit(1);
  });
}

module.exports = { respaldar };
