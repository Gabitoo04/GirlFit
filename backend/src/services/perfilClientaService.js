// =============================================
// GIRL FIT - "Mi perfil" de la clienta (app y web): foto, paleta de colores y eliminar la cuenta
// =============================================
// - Foto de perfil: la ve ella y recepción (Clientes en el panel). Se guarda en la base (fotos_perfil), cuadrada de
//   512 px y sin metadatos (ni GPS). Al quitarla se borra la imagen y queda la marca quitada_en.
// - Paleta: cómo se ve SU app (rosa, lila, coral, menta, cielo, durazno). Se guarda en la cuenta: la sigue en otro
//   celular.
// - Eliminar la cuenta (exigido por Google Play), como en Facebook: con su contraseña, la cuenta queda desactivada
//   30 días; si vuelve a ingresar antes, la recupera. Luego se borran sus datos personales, fotos y biometría. Los
//   pagos y las notas de venta se conservan sin su nombre (obligatorios para la contabilidad).
const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');

const PALETAS = ['rosa', 'lila', 'coral', 'menta', 'cielo', 'durazno'];
const LADO_FOTO = 512;

// Versión de la foto (cambia al subir otra): la app y el panel la ponen en la dirección para no mostrar la anterior
async function versionFoto(clienteId) {
  const [[f]] = await pool.query('SELECT UNIX_TIMESTAMP(actualizado_en) AS v FROM fotos_perfil WHERE cliente_id = ? AND foto IS NOT NULL', [clienteId]);
  return f ? Number(f.v) : null;
}

async function perfil(clienteId) {
  const [[c]] = await pool.query("SELECT paleta FROM clientes WHERE id = ? AND estado = 'Activo'", [clienteId]);
  if (!c) throw new AppError('Tu cuenta no está disponible.', 404);
  return { paleta: PALETAS.includes(c.paleta) ? c.paleta : 'rosa', foto_version: await versionFoto(clienteId) };
}

async function guardarPaleta(clienteId, paleta) {
  if (!PALETAS.includes(paleta)) throw new AppError('Elige una de las paletas de la lista.');
  await pool.query("UPDATE clientes SET paleta = ? WHERE id = ? AND estado = 'Activo'", [paleta === 'rosa' ? null : paleta, clienteId]);
  return perfil(clienteId);
}

// buffer = la imagen tal como llegó del celular (JPG, PNG, WebP o HEIC)
async function guardarFoto(clienteId, buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 100) throw new AppError('No llegó ninguna foto.');
  let foto;
  try {
    foto = await require('sharp')(buffer, { failOn: 'error' })
      .rotate() // según cómo la tomó el celular, antes de quitar los metadatos
      .resize(LADO_FOTO, LADO_FOTO, { fit: 'cover', position: 'attention' }) // cuadrada, centrada en la cara
      .jpeg({ quality: 82, mozjpeg: true }) // sin EXIF ni GPS
      .toBuffer();
  } catch (e) {
    throw new AppError('Esa imagen no se pudo leer. Elige una foto JPG o PNG.');
  }
  await pool.query(
    `INSERT INTO fotos_perfil (cliente_id, foto, quitada_en) VALUES (?, ?, NULL)
     ON DUPLICATE KEY UPDATE foto = VALUES(foto), quitada_en = NULL, actualizado_en = NOW()`, [clienteId, foto]);
  require('../sockets/web').avisarWeb(['cuentas']); // el panel (Clientes) la muestra al instante
  return perfil(clienteId);
}

async function quitarFoto(clienteId) {
  await pool.query('UPDATE fotos_perfil SET foto = NULL, quitada_en = NOW() WHERE cliente_id = ?', [clienteId]);
  require('../sockets/web').avisarWeb(['cuentas']);
  return perfil(clienteId);
}

async function foto(clienteId) {
  const [[f]] = await pool.query('SELECT foto FROM fotos_perfil WHERE cliente_id = ? AND foto IS NOT NULL', [clienteId]);
  return f ? f.foto : null;
}

// ---------- Eliminar la cuenta (como en Facebook: 30 días para arrepentirse) ----------
const DIAS_PARA_ARREPENTIRSE = 30;

// documento = el de quien ingresó a Mi cuenta. Si es socia, su cuenta queda desactivada y se borra a los 30 días;
// si vuelve a ingresar antes, la recupera. Si solo es apoderado (no entrena), se elimina su acceso al momento: las
// cuentas de sus hijas siguen en el gimnasio (lo ve con recepción).
async function pedirEliminacion(documento, { password, confirmacion } = {}) {
  if (!documento) throw new AppError('Vuelve a ingresar con tu DNI y contraseña.', 401);
  if (String(confirmacion || '').trim().toUpperCase() !== 'ELIMINAR') throw new AppError('Escribe ELIMINAR para confirmar.');
  const [[clave]] = await pool.query('SELECT password_hash FROM mi_cuenta_claves WHERE documento = ?', [documento]);
  if (!clave || !(await bcrypt.compare(String(password || ''), clave.password_hash))) throw new AppError('La contraseña no es correcta.', 403);

  const [[c]] = await pool.query("SELECT id FROM clientes WHERE documento = ? AND estado = 'Activo'", [documento]);
  if (!c) {
    await pool.query('DELETE FROM mi_cuenta_dispositivos WHERE documento = ?', [documento]);
    await pool.query('DELETE FROM mi_cuenta_claves WHERE documento = ?', [documento]);
    return { ok: true, tipo: 'apoderado' };
  }
  // Un pedido en camino necesita su dirección y su celular hasta que llegue
  const [[enCurso]] = await pool.query("SELECT COUNT(*) AS n FROM ventas WHERE cliente_id = ? AND entrega IN ('Por enviar', 'En camino')", [c.id]);
  if (Number(enCurso.n)) throw new AppError('Tienes un pedido en camino. Cuando te llegue (o si lo cancelas) podrás eliminar tu cuenta.', 409);

  // Desactivada: se cierran todas sus sesiones (web, app y celulares recordados). La contraseña se conserva para
  // que pueda recuperarla ingresando de nuevo antes de los 30 días.
  await pool.query("UPDATE clientes SET estado = 'Inactivo', eliminacion_pedida_en = NOW(), sesion_desde = NOW(3) WHERE id = ?", [c.id]);
  await pool.query('DELETE FROM mi_cuenta_dispositivos WHERE documento = ?', [documento]);
  const [[f]] = await pool.query(`SELECT DATE_FORMAT(eliminacion_pedida_en + INTERVAL ${DIAS_PARA_ARREPENTIRSE} DAY, '%Y-%m-%d') AS fecha FROM clientes WHERE id = ?`, [c.id]);
  await require('./bitacoraService').sistema('ELIMINACION', `Una clienta pidió eliminar su cuenta desde Mi cuenta (cliente #${c.id}); se borra el ${f.fecha}`, { modulo: 'mi_cuenta', entidad: 'clientes', entidad_id: c.id }).catch(() => {});
  require('../sockets/web').avisarWeb(['cuentas']);
  return { ok: true, tipo: 'clienta', se_borra_el: f.fecha, dias: DIAS_PARA_ARREPENTIRSE };
}

// Al ingresar con DNI y contraseña: si había pedido eliminar su cuenta y aún no pasan los 30 días, la recupera.
// Devuelve true si la recuperó. (La contraseña ya se comprobó antes de llamar.)
async function recuperarSiPidio(documento) {
  const [r] = await pool.query(
    `UPDATE clientes SET estado = 'Activo', eliminacion_pedida_en = NULL
     WHERE documento = ? AND estado = 'Inactivo' AND eliminacion_pedida_en IS NOT NULL
       AND eliminacion_pedida_en > NOW() - INTERVAL ${DIAS_PARA_ARREPENTIRSE} DAY`, [documento]);
  if (r.affectedRows) {
    await require('./bitacoraService').sistema('ACTUALIZACION', 'Una clienta recuperó su cuenta (había pedido eliminarla)', { modulo: 'mi_cuenta' }).catch(() => {});
    require('../sockets/web').avisarWeb(['cuentas']);
  }
  return r.affectedRows > 0;
}

// Borrado definitivo: datos personales, fotos y biometría. Los pagos y las notas de venta quedan sin su nombre. La
// fila queda 'Eliminado' con DNI y correo vacíos: si vuelve a registrarse, es una cuenta nueva sin historial.
async function borrarDatos(clienteId) {
  const [[c]] = await pool.query("SELECT id, documento FROM clientes WHERE id = ? AND estado = 'Inactivo' AND eliminacion_pedida_en IS NOT NULL", [clienteId]);
  if (!c) return false;
  const archivosProgreso = [];
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    // Sesiones, celulares recordados y contraseña (usa su DNI: va antes de borrarlo)
    await require('./miCuentaService').cerrarSesiones(c.id, conn);
    await conn.query("UPDATE clientes_membresias SET estado = 'Cancelada', observaciones = CONCAT(IFNULL(CONCAT(observaciones, ' | '), ''), 'La clienta eliminó su cuenta') WHERE cliente_id = ? AND estado = 'Activa'", [c.id]);
    await conn.query('DELETE FROM patrones_faciales WHERE cliente_id = ?', [c.id]); // biometría: se borra de verdad
    await conn.query('DELETE FROM push_dispositivos WHERE cliente_id = ?', [c.id]); // celulares con avisos de la app
    await conn.query('DELETE FROM credenciales_huella_clientes WHERE cliente_id = ?', [c.id]);
    await require('./cicloService').borrar(c.id, conn); // su ciclo (datos de salud): se borra de verdad
    await conn.query('UPDATE fotos_perfil SET foto = NULL, quitada_en = NOW() WHERE cliente_id = ?', [c.id]);
    const [fotos] = await conn.query("SELECT archivo FROM fotos_progreso WHERE cliente_id = ? AND estado = 'Activa'", [c.id]);
    archivosProgreso.push(...fotos.map(f => f.archivo));
    await conn.query("UPDATE fotos_progreso SET estado = 'Eliminada' WHERE cliente_id = ? AND estado = 'Activa'", [c.id]);
    await conn.query('UPDATE ventas SET direccion_envio = NULL, referencia_envio = NULL, celular_envio = NULL, destino_lat = NULL, destino_lng = NULL WHERE cliente_id = ?', [c.id]);
    if (c.documento) await conn.query('DELETE FROM dni_verificados WHERE documento = ?', [c.documento]);
    await conn.query(
      `UPDATE clientes SET nombre = 'Cuenta eliminada', nombres = NULL, apellidos = NULL, documento = NULL, correo = NULL, correo_verificado = 0,
         telefono = NULL, direccion = NULL, fecha_nacimiento = NULL, consentimiento_biometrico = 0,
         apoderado_nombre = NULL, apoderado_documento = NULL, apoderado_parentesco = NULL, apoderado_correo = NULL, apoderado_telefono = NULL,
         aviso_ingreso_apoderado = 0, paleta = NULL, estado = 'Eliminado', eliminado_en = NOW(), sesion_desde = NOW(3)
       WHERE id = ?`, [c.id]);
    await conn.commit();
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally { conn.release(); }
  // Archivos de las fotos de progreso (fuera de la transacción: la cuenta igual quedó borrada)
  const fs = require('fs'), path = require('path');
  const carpeta = process.env.FOTOS_PROGRESO_DIR || path.join(__dirname, '../../datos-privados/fotos-progreso');
  archivosProgreso.forEach(a => fs.rmSync(path.join(carpeta, path.basename(a)), { force: true }));
  require('./facial/galeria').invalidar(c.id);
  return true;
}

// Recepción, a pedido de la clienta (derecho de cancelación, Ley 29733): borra sus datos al momento, sin los 30 días.
// Para confirmar, recepción escribe el DNI de la clienta (lo ve en su documento: así no se borra a otra por error).
// Lo mismo que el borrado automático: datos personales, fotos, biometría, ciclo y direcciones; los pagos y notas de
// venta quedan sin su nombre (se deben conservar por ley). Sus membresías activas se cancelan.
async function borrarAPedido(clienteId, { documento } = {}) {
  const [[c]] = await pool.query("SELECT id, documento, estado FROM clientes WHERE id = ? AND estado IN ('Activo', 'Inactivo')", [Number(clienteId)]);
  if (!c) throw new AppError('No encontramos a esa clienta (o sus datos ya se borraron).', 404);
  const escrito = String(documento || '').replace(/\s/g, '');
  if (!c.documento) throw new AppError('Esta clienta no tiene DNI registrado: para confirmar, regístralo primero en Editar datos.', 409);
  if (escrito !== String(c.documento)) throw new AppError('El DNI escrito no coincide con el de la clienta. Revísalo en su documento.');
  const [[enCurso]] = await pool.query("SELECT COUNT(*) AS n FROM ventas WHERE cliente_id = ? AND entrega IN ('Por enviar', 'En camino')", [c.id]);
  if (Number(enCurso.n)) throw new AppError('Tiene un pedido de delivery sin entregar. Entrégalo o cancélalo antes de borrar sus datos.', 409);
  await pool.query("UPDATE clientes SET estado = 'Inactivo', eliminacion_pedida_en = NOW() WHERE id = ?", [c.id]);
  await borrarDatos(c.id);
  require('../sockets/web').avisarWeb(['clientes', 'cuentas']);
  return { ok: true, id: c.id };
}

// Tarea del servidor (cada hora): borra las cuentas cuyo plazo de 30 días ya pasó. Si recepción la reactivó desde el
// panel (estado 'Activo'), no se toca.
async function borrarVencidas() {
  const [filas] = await pool.query(
    `SELECT id FROM clientes WHERE estado = 'Inactivo' AND eliminacion_pedida_en IS NOT NULL
       AND eliminacion_pedida_en <= NOW() - INTERVAL ${DIAS_PARA_ARREPENTIRSE} DAY`);
  let n = 0;
  for (const f of filas) { if (await borrarDatos(f.id)) n++; }
  if (n) {
    await require('./bitacoraService').sistema('AUTOMATICO', `Cuentas borradas a los ${DIAS_PARA_ARREPENTIRSE} días de pedir su eliminación: ${n}`, { modulo: 'mi_cuenta' }).catch(() => {});
    require('../sockets/web').avisarWeb(['cuentas']);
  }
  return n;
}

module.exports = { PALETAS, DIAS_PARA_ARREPENTIRSE, perfil, guardarPaleta, guardarFoto, quitarFoto, foto, versionFoto, pedirEliminacion, recuperarSiPidio, borrarDatos, borrarAPedido, borrarVencidas };
