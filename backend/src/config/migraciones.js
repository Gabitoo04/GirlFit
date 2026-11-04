// =============================================
// GIRL FIT - Registro de migraciones de la base de datos
// =============================================
// Cada archivo de documentacion/migraciones/ se aplica UNA vez por base y queda anotado en la tabla
// migraciones_aplicadas (con su huella, para notar si alguien lo cambia después). Lo usan tools/migrar.js
// (npm run migrar), el aviso al arrancar el servidor y la preparación de la base de pruebas.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// MIGRACIONES_DIR: otra carpeta (solo para las pruebas automáticas)
const carpeta = () => process.env.MIGRACIONES_DIR || path.join(__dirname, '../../../documentacion/migraciones');
const TABLA = `CREATE TABLE IF NOT EXISTS migraciones_aplicadas (
  archivo VARCHAR(150) NOT NULL,
  huella CHAR(64) NOT NULL,
  aplicada_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  modo ENUM('Aplicada','Marcada') NOT NULL DEFAULT 'Aplicada',
  PRIMARY KEY (archivo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`;

// Archivos en orden (el nombre empieza con la fecha: AAAA-MM-DD_nombre.sql). También .js para lo que SQL no puede
// hacer solo (p. ej., convertir datos): exporta async function (conn) y corre en la base elegida.
function archivos() {
  if (!fs.existsSync(carpeta())) return [];
  return fs.readdirSync(carpeta()).filter(f => /^\d{4}-\d{2}-\d{2}_.+\.(sql|js)$/.test(f)).sort();
}

// Contenido listo para correr en la base elegida: sin las líneas "USE girlfit_db;" que traen las migraciones
// antiguas (si no, correrla en la base de pruebas cambiaría la base real)
function leer(archivo) {
  const sql = fs.readFileSync(path.join(carpeta(), archivo), 'utf8');
  return {
    sql: sql.replace(/^\s*USE\s+`?\w+`?\s*;\s*$/gim, ''),
    huella: crypto.createHash('sha256').update(sql).digest('hex')
  };
}

async function existeTabla(conn) {
  const [[{ n }]] = await conn.query(
    "SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'migraciones_aplicadas'");
  return n > 0;
}

// { iniciado, aplicadas: [archivo], pendientes: [archivo], cambiadas: [archivo] }
async function estado(conn) {
  const lista = archivos();
  if (!(await existeTabla(conn))) return { iniciado: false, aplicadas: [], pendientes: lista, cambiadas: [] };
  const [filas] = await conn.query('SELECT archivo, huella FROM migraciones_aplicadas');
  const hechas = new Map(filas.map(f => [f.archivo, f.huella]));
  return {
    iniciado: true,
    aplicadas: lista.filter(a => hechas.has(a)),
    pendientes: lista.filter(a => !hechas.has(a)),
    cambiadas: lista.filter(a => hechas.has(a) && hechas.get(a) !== leer(a).huella)
  };
}

// Corre el archivo y lo anota (conn con multipleStatements: true)
async function aplicar(conn, archivo) {
  const { sql, huella } = leer(archivo);
  await conn.query(TABLA);
  if (archivo.endsWith('.js')) {
    const ruta = path.join(carpeta(), archivo);
    delete require.cache[require.resolve(ruta)];
    await require(ruta)(conn);
  } else {
    await conn.query(sql);
  }
  await conn.query("INSERT INTO migraciones_aplicadas (archivo, huella, modo) VALUES (?, ?, 'Aplicada')", [archivo, huella]);
}

// Anota sin correr: para una base que ya tiene esos cambios (la real hoy, o la de pruebas creada desde database.sql)
async function marcar(conn, lista = archivos()) {
  await conn.query(TABLA);
  for (const archivo of lista) {
    await conn.query("INSERT IGNORE INTO migraciones_aplicadas (archivo, huella, modo) VALUES (?, ?, 'Marcada')", [archivo, leer(archivo).huella]);
  }
}

module.exports = { archivos, leer, estado, aplicar, marcar };
