// =============================================
// GIRL FIT - Mi perfil (personal del panel): foto de perfil y asistencia con la cámara
// =============================================
// La foto se ve en el avatar de arriba a la derecha. Si el trabajador acepta (Ley 29733), de esa misma foto se saca
// el patrón de su rostro para que la cámara de Asistencia Facial marque su entrada y salida, sin escanearle la
// cara aparte. Solo sirve para eso: no se usa para iniciar sesión. Al retirar el permiso se borra el patrón.
const sharp = require('sharp');
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');

const TAM_FOTO = 400;
const MAX_BYTES = 6 * 1024 * 1024;

// Rostro de la foto con el mismo motor de la asistencia (se puede reemplazar en las pruebas)
const facial = {
  async analizar(jpeg) {
    const { analizar } = require('./facial/registro');
    const { nombreModelo } = require('./facial');
    const r = await analizar(jpeg);
    if (r.rostros === 0) return { ok: false, motivo: 'En la foto no se ve un rostro. Usa una foto de frente, con buena luz.' };
    if (r.rostros > 1) return { ok: false, motivo: 'En la foto aparece más de una persona. Usa una foto donde estés sola o solo.' };
    if (!r.calidad.ok || !r.descriptor) return { ok: false, motivo: 'El rostro de la foto es muy pequeño o poco claro. Usa una foto más cercana y con buena luz.' };
    return { ok: true, descriptor: r.descriptor, modelo: nombreModelo() };
  }
};

function decodificar(imagen) {
  const m = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(imagen || ''));
  if (!m) throw new AppError('Sube una imagen JPG, PNG o WEBP.');
  const buf = Buffer.from(m[2], 'base64');
  if (!buf.length || buf.length > MAX_BYTES) throw new AppError('La imagen debe pesar menos de 6 MB.');
  return buf;
}

async function datos(usuarioId) {
  const [[u]] = await pool.query(
    `SELECT id, nombre, correo, perfil, foto IS NOT NULL AS tiene_foto, foto_version, asistencia_facial,
            DATE_FORMAT(asistencia_facial_en, '%d/%m/%Y') AS asistencia_facial_en, descriptor_facial IS NOT NULL AS vinculado
     FROM usuarios WHERE id = ?`, [usuarioId]);
  if (!u) throw new AppError('Usuario no encontrado', 404);
  return { ...u, tiene_foto: !!u.tiene_foto, asistencia_facial: !!u.asistencia_facial, vinculado: !!u.vinculado };
}

// Saca el patrón del rostro de la foto guardada (solo si el trabajador lo aceptó)
async function vincular(usuarioId) {
  const [[u]] = await pool.query('SELECT foto, asistencia_facial FROM usuarios WHERE id = ?', [usuarioId]);
  if (!u || !u.asistencia_facial || !u.foto) {
    await pool.query('UPDATE usuarios SET descriptor_facial = NULL, modelo_facial = NULL WHERE id = ?', [usuarioId]);
    require('./facial/galeria').invalidar(); // la cámara deja de reconocerlo al instante
    return { vinculado: false, motivo: null };
  }
  let r;
  try { r = await facial.analizar(u.foto); } catch (e) { r = { ok: false, motivo: 'El reconocimiento facial no está disponible en este momento. Intenta más tarde.' }; }
  await pool.query('UPDATE usuarios SET descriptor_facial = ?, modelo_facial = ? WHERE id = ?',
    [r.ok ? JSON.stringify(r.descriptor) : null, r.ok ? r.modelo : null, usuarioId]);
  require('./facial/galeria').invalidar();
  require('../sockets/web').avisarWeb(['personal']);
  return { vinculado: !!r.ok, motivo: r.ok ? null : r.motivo };
}

async function guardarFoto(usuarioId, imagen) {
  let jpeg;
  try {
    jpeg = await sharp(decodificar(imagen)).rotate().resize(TAM_FOTO, TAM_FOTO, { fit: 'cover', position: 'attention' }).jpeg({ quality: 86 }).toBuffer();
  } catch (e) {
    if (e instanceof AppError) throw e;
    throw new AppError('No se pudo leer la imagen. Prueba con otra foto.');
  }
  await pool.query('UPDATE usuarios SET foto = ?, foto_version = foto_version + 1 WHERE id = ?', [jpeg, usuarioId]);
  const v = await vincular(usuarioId);
  return { ...(await datos(usuarioId)), aviso: v.motivo };
}

async function quitarFoto(usuarioId) {
  await pool.query('UPDATE usuarios SET foto = NULL, foto_version = foto_version + 1, descriptor_facial = NULL, modelo_facial = NULL WHERE id = ?', [usuarioId]);
  require('./facial/galeria').invalidar();
  return datos(usuarioId);
}

// Permiso para usar la foto en la asistencia con la cámara (se puede retirar cuando quiera)
async function asistenciaFacial(usuarioId, acepto) {
  const [[u]] = await pool.query('SELECT perfil FROM usuarios WHERE id = ?', [usuarioId]);
  if (acepto && u && require('../utils/constantes').esEntrenador(u.perfil)) {
    throw new AppError('Las entrenadoras marcan su asistencia a mano: menú de tu foto → Iniciar mi turno.');
  }
  await pool.query('UPDATE usuarios SET asistencia_facial = ?, asistencia_facial_en = IF(?, NOW(), NULL) WHERE id = ?', [acepto ? 1 : 0, acepto ? 1 : 0, usuarioId]);
  const v = await vincular(usuarioId);
  return { ...(await datos(usuarioId)), aviso: v.motivo };
}

async function foto(usuarioId) {
  const [[u]] = await pool.query('SELECT foto FROM usuarios WHERE id = ?', [usuarioId]);
  return u && u.foto ? u.foto : null;
}

module.exports = { datos, guardarFoto, quitarFoto, asistenciaFacial, foto, facial };
