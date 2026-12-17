// =============================================
// GIRL FIT - Consentimiento para datos biométricos (rostro y huella)
// =============================================
// Ley 29733: los datos biométricos son sensibles y requieren consentimiento expreso.
// Menores de 18: consiente su padre, madre o tutor (la ley lo exige bajo 14; aquí se pide a todo menor).
// Sin consentimiento vigente no se pueden registrar patrones y el escáner no reconoce a la clienta.
// Revocar borra al instante sus patrones faciales y huellas.
const { marca } = require('../utils/marca');
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const { fechaLocal } = require('../utils/constantes');

const VERSION = 'v1-2026-10';
const MAYORIA_EDAD = 18;
const PARENTESCOS = ['Madre', 'Padre', 'Tutor legal'];

// Función: lleva el nombre del gimnasio configurado (Datos del gimnasio) en el momento de usarlo
const textoConsentimiento = () => [
  'Autorizo a ' + marca() + ' a recopilar y almacenar patrones de mi rostro y/o huella dactilar (datos biométricos) con la única finalidad de registrar mi asistencia al gimnasio.',
  'Los patrones se guardan como vectores numéricos (no fotografías), no se comparten con terceros y se conservan solo mientras sea socia o hasta que revoque esta autorización.',
  'Puedo revocar este consentimiento en cualquier momento en recepción; mis patrones se eliminarán de inmediato y podré seguir asistiendo con registro manual.',
  'Ley N.° 29733, Ley de Protección de Datos Personales, y su reglamento.'
];
const TEXTO_MENOR = 'Por tratarse de una menor de edad, este consentimiento lo otorga su padre, madre o tutor legal, cuyos datos quedan registrados.';

// Edad en años cumplidos a la fecha (texto AAAA-MM-DD, sin desfase por zona horaria)
function edadEn(nacimiento, hoy = fechaLocal()) {
  const [a, m, d] = nacimiento.split('-').map(Number);
  const [ah, mh, dh] = hoy.split('-').map(Number);
  return ah - a - ((mh < m || (mh === m && dh < d)) ? 1 : 0);
}

function validarNacimiento(fecha) {
  const f = String(fecha || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) throw new AppError('Indica la fecha de nacimiento de la clienta.');
  const [a, m, d] = f.split('-').map(Number);
  const dt = new Date(a, m - 1, d);
  if (dt.getFullYear() !== a || dt.getMonth() !== m - 1 || dt.getDate() !== d) throw new AppError('Fecha de nacimiento inválida.');
  if (f > fechaLocal()) throw new AppError('La fecha de nacimiento no puede ser futura.');
  const edad = edadEn(f);
  if (edad > 110) throw new AppError('Revisa la fecha de nacimiento.');
  return { fecha: f, edad };
}

// Valida los datos del formulario y devuelve lo que se guardará. No toca la BD.
function validarDatos(datos = {}, documentoClienta = null) {
  if (datos.acepta !== true && datos.acepta !== 'true') {
    throw new AppError('Para registrar rostro o huella se necesita el consentimiento expreso para datos biométricos.');
  }
  return validarEdadYApoderado(datos, documentoClienta);
}

// Fecha de nacimiento y, si es menor, su padre, madre o tutor (acepta el contrato y, aparte, la biometría)
function validarEdadYApoderado(datos = {}, documentoClienta = null) {
  const { fecha, edad } = validarNacimiento(datos.fecha_nacimiento);
  const esMenor = edad < MAYORIA_EDAD;
  let apoderado = { nombre: null, documento: null, parentesco: null, correo: null, telefono: null, aviso: false };
  if (esMenor) {
    const nombre = String(datos.apoderado_nombre || '').trim().replace(/\s+/g, ' ');
    const documento = String(datos.apoderado_documento || '').trim();
    const parentesco = String(datos.apoderado_parentesco || '').trim();
    if (nombre.length < 5) throw new AppError(`La clienta tiene ${edad} años: indica el nombre completo de su padre, madre o tutor.`);
    require('../utils/validar').nombrePersona(nombre, { campo: 'El nombre del apoderado' });
    if (!/^[A-Za-z0-9]{8,12}$/.test(documento)) throw new AppError('Indica el DNI o carné de extranjería del padre, madre o tutor.');
    if (documentoClienta && documento === String(documentoClienta).trim()) throw new AppError('El documento del apoderado no puede ser el de la menor.');
    // Madre, Padre, Tutor legal u otro familiar escrito (Tía, Abuela, Hermana mayor...)
    if (!PARENTESCOS.includes(parentesco) && !/^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ ]{3,20}$/.test(parentesco)) {
      throw new AppError('Indica el parentesco del apoderado: Madre, Padre, Tutor legal u otro familiar (por ejemplo, Tía o Abuela; hasta 20 letras).');
    }
    // Contacto del apoderado: entra a "Mi cuenta" con él y, si autoriza, recibe un aviso con foto cada vez que el menor ingresa
    const validar = require('../utils/validar');
    const correo = validar.correo(datos.apoderado_correo, { campo: 'El correo del apoderado' });
    const telefono = validar.celular(datos.apoderado_telefono, { campo: 'El celular del apoderado' });
    const aviso = datos.aviso_ingreso_apoderado === true || datos.aviso_ingreso_apoderado === 'true';
    if (aviso && !correo) throw new AppError('Para enviar el aviso de cada ingreso, indica el correo del apoderado.');
    apoderado = { nombre: nombre.slice(0, 150), documento, parentesco, correo, telefono, aviso };
  }
  return { fecha_nacimiento: fecha, edad, esMenor, apoderado };
}

// conn: conexión/transacción de mysql2 o sequelize ({ query })
async function registrarOtorgado(clienteId, v, { usuarioId = null, ip = null, ejecutar }) {
  await ejecutar('UPDATE clientes SET fecha_nacimiento = ?, consentimiento_biometrico = 1 WHERE id = ?', [v.fecha_nacimiento, clienteId]);
  await ejecutar(
    `INSERT INTO consentimientos_biometricos
       (cliente_id, accion, version_texto, es_menor, edad, apoderado_nombre, apoderado_documento, apoderado_parentesco, registrado_por, ip)
     VALUES (?, 'Otorgado', ?, ?, ?, ?, ?, ?, ?, ?)`,
    [clienteId, VERSION, v.esMenor ? 1 : 0, v.edad, v.apoderado.nombre, v.apoderado.documento, v.apoderado.parentesco, usuarioId, ip]);
}

async function obtenerCliente(clienteId) {
  const [[c]] = await pool.query(
    "SELECT id, nombre, documento, estado, DATE_FORMAT(fecha_nacimiento, '%Y-%m-%d') AS fecha_nacimiento, consentimiento_biometrico FROM clientes WHERE id = ?",
    [clienteId]);
  if (!c || c.estado === 'Eliminado') throw new AppError('Clienta no encontrada.', 404);
  return c;
}

async function otorgar(clienteId, datos, { usuarioId, ip } = {}) {
  const c = await obtenerCliente(clienteId);
  const v = validarDatos(datos, c.documento);
  await registrarOtorgado(c.id, v, { usuarioId, ip, ejecutar: (sql, p) => pool.query(sql, p) });
  require('./facial/galeria').invalidar(c.id); // sus patrones existentes vuelven a reconocerse
  return { cliente: c, ...v };
}

// Revoca y borra toda la biometría de la clienta.
// interno = true: lo llama el sistema (p. ej. al eliminar a la clienta), sin exigir motivo ni estado.
async function revocar(clienteId, motivo, { usuarioId = null, ip = null, interno = false } = {}) {
  motivo = String(motivo || '').trim();
  let c = null;
  if (!interno) {
    c = await obtenerCliente(clienteId);
    if (motivo.length < 3) throw new AppError('Indica el motivo de la revocación.');
  }
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    // Primero se bloquea a la clienta: la cámara (aprendizaje.js) no puede guardar un patrón nuevo mientras se revoca
    const [[{ vigente }]] = await conn.query('SELECT consentimiento_biometrico AS vigente FROM clientes WHERE id = ? FOR UPDATE', [clienteId]);
    const [[{ patrones }]] = await conn.query('SELECT COUNT(*) AS patrones FROM patrones_faciales WHERE cliente_id = ?', [clienteId]);
    const [[{ huellas }]] = await conn.query('SELECT COUNT(*) AS huellas FROM credenciales_huella_clientes WHERE cliente_id = ?', [clienteId]);
    await conn.query('DELETE FROM patrones_faciales WHERE cliente_id = ?', [clienteId]);
    await conn.query('DELETE FROM credenciales_huella_clientes WHERE cliente_id = ?', [clienteId]);
    await conn.query('UPDATE clientes SET consentimiento_biometrico = 0 WHERE id = ?', [clienteId]);
    if (vigente || patrones || huellas || !interno) {
      await conn.query(
        "INSERT INTO consentimientos_biometricos (cliente_id, accion, version_texto, motivo, registrado_por, ip) VALUES (?, 'Revocado', ?, ?, ?, ?)",
        [clienteId, VERSION, motivo.slice(0, 255) || null, usuarioId, ip]);
    }
    await conn.commit();
    require('./facial/galeria').invalidar(clienteId);
    return { cliente: c, patrones: Number(patrones), huellas: Number(huellas) };
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}

async function exigirVigente(clienteId) {
  const c = await obtenerCliente(clienteId);
  if (!c.consentimiento_biometrico) {
    throw new AppError('Esta clienta no tiene consentimiento vigente para datos biométricos. Regístralo primero (botón "Consentimiento").', 403);
  }
  return c;
}

async function historial(clienteId) {
  const [filas] = await pool.query(
    `SELECT k.id, k.accion, k.version_texto, k.es_menor, k.edad, k.apoderado_nombre, k.apoderado_documento,
            k.apoderado_parentesco, k.motivo, k.creado_en, u.nombre AS usuario
     FROM consentimientos_biometricos k LEFT JOIN usuarios u ON u.id = k.registrado_por
     WHERE k.cliente_id = ? ORDER BY k.id DESC`, [clienteId]);
  return filas;
}

module.exports = {
  get TEXTO() { return require('../utils/marca').adaptarTodo(textoConsentimiento()); },
  VERSION, MAYORIA_EDAD, PARENTESCOS, TEXTO_MENOR, validarEdadYApoderado, validarNacimiento,
  validarDatos, registrarOtorgado, otorgar, revocar, exigirVigente, historial
};
