// Huella del personal para marcar su turno (Usuarios -> la trabajadora -> Registrar huella)
// Es un dato biométrico (Ley 29733): se pide confirmar que la trabajadora lo autorizó y queda la fecha y la bitácora.
// Si ya tiene su huella como clienta (mismo DNI), no se registra otra: esa misma le sirve para su turno.
const { pool } = require('../../config/db');
const huella = require('../../services/huellaService');
const { rpID, origin } = require('./huellaController');
const { AppError } = require('../../utils/errores');
const bitacora = require('../../services/bitacoraService');
const { json } = require('../../utils/controlador');

const anotar = (req, accion, texto, id) => bitacora.desdeReq(req, accion, texto, { modulo: 'usuarios', entidad: 'usuarios', entidad_id: id });

async function trabajadora(id) {
  const [[u]] = await pool.query("SELECT id, nombre, dni, estado FROM usuarios WHERE id = ? AND estado = 'Activo'", [Number(id) || 0]);
  if (!u) throw new AppError('Usuario no encontrado o inactivo.', 404);
  if (!u.dni) throw new AppError('Primero registra su DNI (Editar): con él se la reconoce también si es socia.', 400);
  if (await huella.huellaDelOtroLado({ usuarioDni: u.dni })) {
    throw new AppError('Ya tiene su huella registrada como clienta: con esa misma huella marca su turno, no hace falta otra.', 409);
  }
  return u;
}

module.exports = {
  opciones: json(async (req, body) => {
    if (body.autoriza !== true) throw new AppError('Confirma que la trabajadora autorizó el uso de su huella.', 400);
    const u = await trabajadora(req.params.id);
    const opciones = await huella.opcionesRegistro(rpID(req), { nombre: u.nombre, documento: u.dni });
    req.session.webauthnRegistroPersonal = { challenge: opciones.challenge, usuario_id: u.id };
    return opciones;
  }),

  guardar: json(async (req, body) => {
    const u = await trabajadora(req.params.id);
    const pedido = req.session.webauthnRegistroPersonal;
    req.session.webauthnRegistroPersonal = undefined; // un solo uso
    if (!pedido || pedido.usuario_id !== u.id) throw new AppError('Primero pide la huella al lector.');
    const cred = await huella.verificarRegistro({ respuesta: body, challenge: pedido.challenge, origin: origin(req), rpID: rpID(req) });
    await huella.guardarPersonal(u.id, cred);
    await pool.query('UPDATE usuarios SET huella_autorizada_en = COALESCE(huella_autorizada_en, NOW()) WHERE id = ?', [u.id]);
    await anotar(req, 'MODIFICACION', `Registró la huella de ${u.nombre} para marcar su turno (autorizada por ella)`, u.id);
    require('../../sockets/web').avisarWeb(['personal']);
    return { success: true };
  }),

  // Biometría: se borra de verdad (excepción al borrado lógico)
  quitar: json(async (req) => {
    const [[u]] = await pool.query('SELECT id, nombre FROM usuarios WHERE id = ?', [Number(req.params.id) || 0]);
    if (!u) throw new AppError('Usuario no encontrado.', 404);
    const [r] = await pool.query('DELETE FROM credenciales_huella_personal WHERE usuario_id = ?', [u.id]);
    await pool.query('UPDATE usuarios SET huella_autorizada_en = NULL WHERE id = ?', [u.id]);
    if (r.affectedRows) await anotar(req, 'ELIMINACION', `Quitó la huella de ${u.nombre}`, u.id);
    require('../../sockets/web').avisarWeb(['personal']);
    return { success: true, huellas: r.affectedRows };
  })
};
