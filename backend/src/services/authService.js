const usuarioRepository = require('../repositories/usuarioRepository');
const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');
const bitacoraService = require('./bitacoraService');
const emailService = require('./emailService');
const { AppError } = require('../utils/errores');

class AuthService {
  // ip: solo para la bitácora de auditoría (intentos fallidos y bloqueos)
  async login(correo, password_plana, ip = null) {
    // 1. Buscar usuario por correo
    const usuario = await usuarioRepository.findByEmailWithPassword(correo);
    if (!usuario) {
      throw new AppError('Credenciales inválidas o usuario inactivo', 401);
    }

    // 2. Verificar estado de bloqueo consultando directamente a MySQL para evitar problemas de zona horaria
    const [rows] = await pool.execute(
      'SELECT intentos_fallidos, TIMESTAMPDIFF(MINUTE, NOW(), bloqueado_hasta) as minutos_restantes, (bloqueado_hasta > NOW()) as esta_bloqueado FROM usuarios WHERE id = ?',
      [usuario.id]
    );
    
    if (rows.length > 0) {
      const dbInfo = rows[0];
      // Si MySQL dice que está bloqueado
      if (dbInfo.esta_bloqueado === 1) {
        const tiempoFaltante = dbInfo.minutos_restantes > 0 ? dbInfo.minutos_restantes : 1;
        throw new AppError(`Cuenta bloqueada por múltiples intentos fallidos. Intente de nuevo en ${tiempoFaltante} minuto(s).`, 401);
      } else if (dbInfo.esta_bloqueado === 0 && usuario.bloqueado_hasta !== null) {
        // El bloqueo ya expiró según MySQL, limpiar la DB
        await pool.execute('UPDATE usuarios SET intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id = ?', [usuario.id]);
        usuario.intentos_fallidos = 0;
      } else {
        // Sincronizar los intentos con lo que dice la DB fresca
        usuario.intentos_fallidos = dbInfo.intentos_fallidos;
      }
    }

    // 3. Verificar contraseña
    const esValida = await bcrypt.compare(password_plana, usuario.password_hash);
    if (!esValida) {
      // Incrementar intentos fallidos
      const nuevosIntentos = (usuario.intentos_fallidos || 0) + 1;
      
      if (nuevosIntentos >= 3) {
        // Bloquear usando el NOW() nativo de MySQL
        await pool.execute('UPDATE usuarios SET intentos_fallidos = ?, bloqueado_hasta = DATE_ADD(NOW(), INTERVAL 15 MINUTE) WHERE id = ?', [nuevosIntentos, usuario.id]);
        
        emailService.enviarAlertaBloqueo(usuario.correo, usuario.nombre).catch(() => {}); // aviso al dueño de la cuenta

        await bitacoraService.registrar(usuario.id, 'BLOQUEO', `Cuenta bloqueada 15 minutos tras ${nuevosIntentos} intentos fallidos`, { modulo: 'auth', entidad: 'usuarios', entidad_id: usuario.id, ip });
        throw new AppError('Cuenta bloqueada por múltiples intentos fallidos. Intente de nuevo en 15 minutos.', 401);
      } else {
        await pool.execute('UPDATE usuarios SET intentos_fallidos = ? WHERE id = ?', [nuevosIntentos, usuario.id]);
        await bitacoraService.registrar(usuario.id, 'LOGIN_FALLIDO', `Contraseña incorrecta (intento ${nuevosIntentos}/3)`, { modulo: 'auth', entidad: 'usuarios', entidad_id: usuario.id, ip });
        throw new AppError(`Credenciales inválidas. Intentos fallidos: ${nuevosIntentos}/3`, 401);
      }
    }

    // Login exitoso: Resetear intentos fallidos si los había
    if (usuario.intentos_fallidos > 0 || usuario.bloqueado_hasta) {
      await pool.execute('UPDATE usuarios SET intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id = ?', [usuario.id]);
    }

    // Retornamos los datos limpios para la sesión
    return {
      id: usuario.id,
      nombre: usuario.nombre,
      correo: usuario.correo,
      perfil: usuario.perfil,
      sello: require('../middlewares/sesionVigente').sello(usuario.password_hash)
    };
  }
}

module.exports = new AuthService();
