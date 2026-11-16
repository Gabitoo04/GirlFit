// =============================================
// GIRL FIT - Fotos de progreso de las socias (app)
// =============================================
// La socia sube sus fotos de antes/después desde la app. Son PRIVADAS: solo las ve ella con su sesión de Mi cuenta;
// ni la entrenadora ni el panel tienen acceso. Se guardan fuera de las carpetas públicas (FOTOS_PROGRESO_DIR).
// Cada foto se vuelve a codificar con sharp: se gira según el celular, se achica a 1600 px como máximo y se le quitan
// los datos ocultos (EXIF: ubicación GPS, modelo del celular, fecha), que dirían dónde vive o entrena.
// Eliminar: se borra el archivo (es una foto personal) y la fila queda como 'Eliminada'.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');

const MAX_FOTOS = 200;           // activas por socia
const MAX_LADO = 1600;           // px del lado más largo
const carpeta = () => process.env.FOTOS_PROGRESO_DIR || path.join(__dirname, '../../datos-privados/fotos-progreso');
const rutaDe = (archivo) => path.join(carpeta(), path.basename(archivo)); // basename: nunca sale de la carpeta

async function listar(clienteId) {
  const [filas] = await pool.query(
    "SELECT id, ancho, alto, DATE_FORMAT(creado_en, '%Y-%m-%d %H:%i') AS fecha FROM fotos_progreso WHERE cliente_id = ? AND estado = 'Activa' ORDER BY creado_en DESC, id DESC",
    [clienteId]);
  return filas;
}

// buffer = la imagen tal como llegó (JPG, PNG, WebP o HEIC). Devuelve la foto guardada.
async function subir(clienteId, buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 100) throw new AppError('No llegó ninguna foto.');
  const sharp = require('sharp');
  let salida;
  try {
    salida = await sharp(buffer, { failOn: 'error' })
      .rotate() // según la orientación que guardó el celular (antes de quitar los metadatos)
      .resize({ width: MAX_LADO, height: MAX_LADO, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 82, mozjpeg: true }) // sin withMetadata(): el archivo sale sin EXIF ni GPS
      .toBuffer({ resolveWithObject: true });
  } catch (e) {
    throw new AppError('Esa imagen no se pudo leer. Elige una foto JPG o PNG.');
  }
  const archivo = crypto.randomBytes(16).toString('hex') + '.jpg';
  fs.mkdirSync(carpeta(), { recursive: true });
  // Contar y guardar bajo un candado: varias fotos subidas a la vez no pasan el tope
  return require('../utils/candado').conCandado(`fotos-progreso:${clienteId}`, async () => {
    const [[{ n }]] = await pool.query("SELECT COUNT(*) AS n FROM fotos_progreso WHERE cliente_id = ? AND estado = 'Activa'", [clienteId]);
    if (n >= MAX_FOTOS) throw new AppError(`Puedes guardar hasta ${MAX_FOTOS} fotos. Elimina algunas para subir nuevas.`);
    fs.writeFileSync(rutaDe(archivo), salida.data);
    try {
      const [r] = await pool.query('INSERT INTO fotos_progreso (cliente_id, archivo, bytes, ancho, alto) VALUES (?, ?, ?, ?, ?)',
        [clienteId, archivo, salida.data.length, salida.info.width, salida.info.height]);
      return { id: r.insertId, ancho: salida.info.width, alto: salida.info.height };
    } catch (e) {
      fs.rmSync(rutaDe(archivo), { force: true });
      throw e;
    }
  });
}

// Ruta del archivo de una foto de ESTA socia (null si no es suya o se eliminó)
async function archivo(clienteId, id) {
  const [[f]] = await pool.query("SELECT archivo FROM fotos_progreso WHERE id = ? AND cliente_id = ? AND estado = 'Activa'", [Number(id) || 0, clienteId]);
  if (!f) return null;
  const ruta = rutaDe(f.archivo);
  return fs.existsSync(ruta) ? ruta : null;
}

async function eliminar(clienteId, id) {
  const [[f]] = await pool.query("SELECT id, archivo FROM fotos_progreso WHERE id = ? AND cliente_id = ? AND estado = 'Activa'", [Number(id) || 0, clienteId]);
  if (!f) throw new AppError('No encontramos esa foto en tu cuenta.', 404);
  await pool.query("UPDATE fotos_progreso SET estado = 'Eliminada' WHERE id = ?", [f.id]);
  fs.rmSync(rutaDe(f.archivo), { force: true });
  return { ok: true };
}

module.exports = { listar, subir, archivo, eliminar, MAX_FOTOS };
