const usuarioRepository = require('../repositories/usuarioRepository');
const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const validar = require('../utils/validar');

// Misma regla que la recuperación de contraseña
const validarPassword = (password) => require('../utils/validar').contrasena(password);

async function validarPerfil(nombre) {
  const [rows] = await pool.execute("SELECT id FROM perfiles WHERE nombre = ? AND estado = 'Activo'", [nombre]);
  if (rows.length === 0) throw new AppError('El perfil seleccionado no está registrado.');
}

// Solo un Admin crea Admins o edita a un Admin; nadie cambia su propio perfil ni su estado (ni volverse Admin
// ni dejar el sistema sin Admin por error). El perfil de quien hace el cambio se lee de la BD.
async function perfilDe(usuarioId) {
  const [[u]] = await pool.execute('SELECT perfil FROM usuarios WHERE id = ?', [usuarioId || 0]);
  return u ? u.perfil : null;
}
async function revisarPermiso(usuarioSesionId, { perfilNuevo, objetivo = null, estadoNuevo } = {}) {
  const esAdmin = (await perfilDe(usuarioSesionId)) === 'Admin';
  if (objetivo && Number(objetivo.id) === Number(usuarioSesionId)) {
    if (perfilNuevo !== undefined && perfilNuevo !== objetivo.perfil) throw new AppError('No puedes cambiar tu propio perfil.', 403);
    if (estadoNuevo !== undefined && estadoNuevo !== objetivo.estado) throw new AppError('No puedes cambiar el estado de tu propia cuenta.', 403);
  }
  if (esAdmin) return;
  if (objetivo && objetivo.perfil === 'Admin') throw new AppError('Solo un administrador puede editar a otro administrador.', 403);
  if (perfilNuevo === 'Admin') throw new AppError('Solo un administrador puede asignar el perfil Administrador.', 403);
}

// Datos personales del usuario del staff (nombre y correo obligatorios; DNI y celular opcionales)
function datosUsuario(data) {
  return {
    nombre: validar.nombrePersona(data.nombre),
    correo: validar.correo(data.correo, { obligatorio: true }),
    dni: validar.dni(data.dni, { obligatorio: false }),
    celular: validar.celular(data.celular)
  };
}

// Género del personal: solo Femenino o Masculino (por defecto Femenino)
function generoDe(v) {
  if (v === undefined || v === null || v === '') return 'Femenino';
  if (!['Femenino', 'Masculino'].includes(v)) throw new AppError('Elige el género: Femenino o Masculino.');
  return v;
}

class UsuarioService {
  async obtenerUsuarios() {
    return await usuarioRepository.findAll();
  }

  async crearUsuario(data, usuarioSesionId) {
    Object.assign(data, datosUsuario(data));
    const existe = await usuarioRepository.findByEmail(data.correo);
    // Un trabajador eliminado que vuelve (mismo correo): se reutiliza su registro con los datos nuevos (borrado lógico)
    if (existe && existe.estado !== 'Eliminado') {
      throw new AppError('El correo ya está registrado.');
    }
    await validarPerfil(data.perfil || 'Recepcionista');
    await revisarPermiso(usuarioSesionId, { perfilNuevo: data.perfil || 'Recepcionista' });
    validarPassword(data.password); // antes, sin contraseña se creaba un usuario que nunca podía entrar

    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(data.password, salt);

    const campos = {
      nombre: data.nombre,
      correo: data.correo,
      password_hash: password_hash,
      perfil: data.perfil || 'Recepcionista',
      dni: data.dni || null,
      celular: data.celular || null,
      contrato_planta: data.contrato_planta === true,
      genero: generoDe(data.genero),
      estado: data.estado || 'Activo'
    };
    if (existe) {
      await usuarioRepository.update(existe.id, { ...campos, intentos_fallidos: 0, bloqueado_hasta: null });
      const vuelto = await usuarioRepository.findById(existe.id);
      vuelto.recuperado = true;
      return vuelto;
    }
    return await usuarioRepository.create(campos);
  }

  async actualizarUsuario(id, data, usuarioSesionId) {
    Object.assign(data, datosUsuario(data));
    const existe = await usuarioRepository.findByEmail(data.correo);
    if (existe && existe.id !== parseInt(id)) {
      throw new AppError('El correo ya pertenece a otro usuario.');
    }
    if (data.perfil) await validarPerfil(data.perfil);
    const objetivo = await usuarioRepository.findById(id);
    if (!objetivo) throw new AppError('Usuario no encontrado.', 404);
    await revisarPermiso(usuarioSesionId, { objetivo, perfilNuevo: data.perfil || undefined, estadoNuevo: data.estado || undefined });

    const payload = {
      nombre: data.nombre,
      correo: data.correo,
      perfil: data.perfil,
      dni: data.dni || null,
      celular: data.celular || null,
      estado: data.estado
    };
    if (typeof data.contrato_planta === 'boolean') payload.contrato_planta = data.contrato_planta;
    if (data.genero !== undefined) payload.genero = generoDe(data.genero);

    // Actualizar contraseña solo si el admin escribe una nueva
    if (data.password && data.password.trim() !== '') {
      validarPassword(data.password);
      const salt = await bcrypt.genSalt(10);
      payload.password_hash = await bcrypt.hash(data.password, salt);
    }

    const actualizado = await usuarioRepository.update(id, payload);
    if (!actualizado) throw new AppError('Usuario no encontrado.', 404);
    return actualizado;
  }

  async eliminarUsuario(id, usuarioSesionId) {
    if (parseInt(id) === parseInt(usuarioSesionId)) {
      throw new AppError('No puedes eliminar tu propia cuenta mientras la usas.', 403);
    }
    
    const target = await usuarioRepository.findById(id);
    if (target && target.perfil === 'Admin') {
      throw new AppError('No puedes eliminar a un Administrador del sistema.', 403);
    }

    const eliminado = await usuarioRepository.logicalDelete(id);
    if (!eliminado) throw new AppError('Usuario no encontrado.', 404);
    // Biometría: al eliminarla se borra su huella (excepción al borrado lógico)
    await pool.query('DELETE FROM credenciales_huella_personal WHERE usuario_id = ?', [id]);
    await pool.query('UPDATE usuarios SET huella_autorizada_en = NULL WHERE id = ?', [id]);
    return eliminado;
  }
}

module.exports = new UsuarioService();
