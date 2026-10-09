const usuarioRepository = require('../repositories/usuarioRepository');
const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');

// Misma regla que la recuperación de contraseña
function validarPassword(password) {
  const p = String(password || '');
  if (p.length < 8 || !/[A-Za-z]/.test(p) || !/[0-9]/.test(p)) {
    throw new Error('La contraseña debe tener al menos 8 caracteres, con letras y números.');
  }
}

async function validarPerfil(nombre) {
  const [rows] = await pool.execute("SELECT id FROM perfiles WHERE nombre = ? AND estado = 'Activo'", [nombre]);
  if (rows.length === 0) throw new Error('El perfil seleccionado no está registrado.');
}

class UsuarioService {
  async obtenerUsuarios() {
    return await usuarioRepository.findAll();
  }

  async crearUsuario(data, usuarioSesionId) {
    // Validar correo
    const existe = await usuarioRepository.findByEmail(data.correo);
    if (existe) {
      throw new Error('El correo ya está registrado.');
    }
    await validarPerfil(data.perfil || 'Recepcionista');
    validarPassword(data.password); // antes, sin contraseña se creaba un usuario que nunca podía entrar

    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(data.password, salt);

    const nuevoUsuario = await usuarioRepository.create({
      nombre: data.nombre,
      correo: data.correo,
      password_hash: password_hash,
      perfil: data.perfil || 'Recepcionista',
      dni: data.dni || null,
      celular: data.celular || null,
      estado: data.estado || 'Activo'
    });

    return nuevoUsuario;
  }

  async actualizarUsuario(id, data, usuarioSesionId) {
    const existe = await usuarioRepository.findByEmail(data.correo);
    if (existe && existe.id !== parseInt(id)) {
      throw new Error('El correo ya pertenece a otro usuario.');
    }
    if (data.perfil) await validarPerfil(data.perfil);

    const payload = {
      nombre: data.nombre,
      correo: data.correo,
      perfil: data.perfil,
      dni: data.dni || null,
      celular: data.celular || null,
      estado: data.estado
    };

    // Actualizar contraseña solo si el admin escribe una nueva
    if (data.password && data.password.trim() !== '') {
      validarPassword(data.password);
      const salt = await bcrypt.genSalt(10);
      payload.password_hash = await bcrypt.hash(data.password, salt);
    }

    const actualizado = await usuarioRepository.update(id, payload);
    if (!actualizado) throw new Error('Usuario no encontrado.');
    
    return actualizado;
  }

  async eliminarUsuario(id, usuarioSesionId) {
    if (parseInt(id) === parseInt(usuarioSesionId)) {
      throw new Error('No puedes eliminar tu propia cuenta mientras la usas.');
    }
    
    const target = await usuarioRepository.findById(id);
    if (target && target.perfil === 'Admin') {
      throw new Error('No puedes eliminar a un Administrador del sistema.');
    }

    const eliminado = await usuarioRepository.logicalDelete(id);
    if (!eliminado) throw new Error('Usuario no encontrado.');
    return eliminado;
  }
}

module.exports = new UsuarioService();
