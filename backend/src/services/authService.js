const usuarioRepository = require('../repositories/usuarioRepository');
const bcrypt = require('bcryptjs');

class AuthService {
  async login(correo, password_plana) {
    // 1. Buscar usuario por correo
    const usuario = await usuarioRepository.findByEmailWithPassword(correo);
    if (!usuario) {
      throw new Error('Credenciales inválidas o usuario inactivo');
    }

    // 2. Verificar contraseña
    const esValida = await bcrypt.compare(password_plana, usuario.password_hash);
    if (!esValida) {
      throw new Error('Credenciales inválidas');
    }

    // Retornamos los datos limpios para la sesión
    return {
      id: usuario.id,
      nombre: usuario.nombre,
      correo: usuario.correo,
      perfil: usuario.perfil,
      two_factor_enabled: usuario.two_factor_enabled
    };
  }
}

module.exports = new AuthService();
