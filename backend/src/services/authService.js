const usuarioRepository = require('../repositories/usuarioRepository');
const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');
const nodemailer = require('nodemailer');
const bitacoraService = require('./bitacoraService');

class AuthService {
  // ip: solo para la bitácora de auditoría (intentos fallidos y bloqueos)
  async login(correo, password_plana, ip = null) {
    // 1. Buscar usuario por correo
    const usuario = await usuarioRepository.findByEmailWithPassword(correo);
    if (!usuario) {
      throw new Error('Credenciales inválidas o usuario inactivo');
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
        throw new Error(`Cuenta bloqueada por múltiples intentos fallidos. Intente de nuevo en ${tiempoFaltante} minuto(s).`);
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
        
        // Enviar correo de alerta de bloqueo
        try {
          const transporter = nodemailer.createTransport({
            service: 'gmail',
            auth: { 
              user: process.env.GMAIL_USER, 
              pass: process.env.GMAIL_APP_PASSWORD 
            }
          });
          
          transporter.sendMail({
            from: '"GIRL FIT Seguridad" <' + process.env.GMAIL_USER + '>',
            to: usuario.correo,
            subject: 'Alerta de Seguridad: Cuenta Bloqueada Temporalmente',
            html: `
              <div style="font-family: Arial, sans-serif; padding: 20px; max-width: 600px; margin: auto; border: 1px solid #ddd; border-radius: 10px;">
                <h2 style="color: #dc3545; text-align: center;">Bloqueo por Intentos Fallidos</h2>
                <p>Hola <strong>${usuario.nombre}</strong>,</p>
                <p>Tu cuenta ha sido bloqueada temporalmente por 15 minutos debido a múltiples intentos fallidos de inicio de sesión.</p>
                <p>Si fuiste tú y olvidaste tu contraseña, puedes restablecerla ahora mismo haciendo clic en el siguiente enlace:</p>
                <div style="text-align: center; margin: 30px 0;">
                  <a href="http://localhost:3000/recuperar.html" style="background-color: #f192b9; color: white; padding: 12px 25px; text-decoration: none; border-radius: 5px; font-weight: bold;">Recuperar Contraseña</a>
                </div>
                <p style="color: #888; font-size: 14px;">Si no fuiste tú, te recomendamos cambiar tu contraseña inmediatamente o contactar a la administración.</p>
                <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
                <p style="text-align: center; font-size: 12px; color: #aaa;">GIRL FIT Gym &copy; ${new Date().getFullYear()}</p>
              </div>
            `
          }).catch(e => console.error("Error enviando email:", e));
        } catch (emailError) {
          console.error("Error inicializando nodemailer:", emailError);
        }

        await bitacoraService.registrar(usuario.id, 'BLOQUEO', `Cuenta bloqueada 15 minutos tras ${nuevosIntentos} intentos fallidos`, { modulo: 'auth', entidad: 'usuarios', entidad_id: usuario.id, ip });
        throw new Error('Cuenta bloqueada por múltiples intentos fallidos. Intente de nuevo en 15 minutos.');
      } else {
        await pool.execute('UPDATE usuarios SET intentos_fallidos = ? WHERE id = ?', [nuevosIntentos, usuario.id]);
        await bitacoraService.registrar(usuario.id, 'LOGIN_FALLIDO', `Contraseña incorrecta (intento ${nuevosIntentos}/3)`, { modulo: 'auth', entidad: 'usuarios', entidad_id: usuario.id, ip });
        throw new Error(`Credenciales inválidas. Intentos fallidos: ${nuevosIntentos}/3`);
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
      perfil: usuario.perfil
    };
  }
}

module.exports = new AuthService();
