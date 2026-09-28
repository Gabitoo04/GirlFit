const bitacoraService = require('../services/bitacoraService');
const authService = require('../services/authService');
const { pool } = require('../config/db');
const speakeasy = require('speakeasy');
const qrcode = require('qrcode');
const usuarioRepository = require('../repositories/usuarioRepository');

class AuthController {
  async login(req, res) {
    try {
      const correo = req.body.correo || req.body.email;
      const { password } = req.body;
      
      const usuario = await authService.login(correo, password);
        
        // Establecer sesión inmediatamente (2FA desactivado por solicitud del docente)
        req.session.userId = usuario.id;
        req.session.userNombre = usuario.nombre;
        req.session.userCorreo = usuario.correo;
        req.session.userPerfil = usuario.perfil;
        
        // Registrar ingreso
        try {
          await pool.execute('INSERT INTO log_ingresos (usuario_id) VALUES (?)', [usuario.id]);
          await bitacoraService.registrar(usuario.id, 'LOGIN', 'Inicio de sesión exitoso');
        } catch (e) { console.error('Error guardando log de ingreso:', e); }
        
        return res.json({ success: true, redirect: 'dashboard.html' });
        
      } catch (error) {
      if (error.message.includes('Credenciales') || error.message.includes('Cuenta bloqueada')) {
        return res.status(401).json({ error: error.message });
      }
      console.error('[AuthController] login error:', error);
      res.status(500).json({ error: 'Error interno del servidor' });
    }
  }

  async verifyLogin2FA(req, res) {
    try {
      const { token } = req.body;
      const tempUser = req.session.temp2faUser;
      if (!tempUser) return res.status(401).json({ error: 'Sesión 2FA expirada o inválida' });

      // Fetch the secret directly from DB since it's not in the tempUser object (authService didn't return it)
      const fullUser = await usuarioRepository.findById(tempUser.id);
      
      const isValid = speakeasy.totp.verify({ 
        secret: fullUser.two_factor_secret,
        encoding: 'base32',
        token: token
      });
      
      if (!isValid) return res.status(400).json({ error: 'Código inválido' });
      
      // Establecer sesión
      req.session.userId = tempUser.id;
      req.session.userNombre = tempUser.nombre;
      req.session.userCorreo = tempUser.correo;
      req.session.userPerfil = tempUser.perfil;
      
      req.session.temp2faUser = undefined;

      // Registrar ingreso
      try {
        await pool.execute('INSERT INTO log_ingresos (usuario_id) VALUES (?)', [tempUser.id]);
        await bitacoraService.registrar(tempUser.id, 'LOGIN', 'Inicio de sesión exitoso');
      } catch (e) { }

      res.json({ success: true, redirect: 'dashboard.html' });
    } catch (error) {
      res.status(500).json({ error: 'Error interno' });
    }
  }

  async setup2FA(req, res) {
    try {
      const userId = req.session.userId || (req.session.temp2faUser && req.session.temp2faUser.id);
      if (!userId) return res.status(401).json({ error: 'No autorizado' });
      const user = await usuarioRepository.findById(userId);
      
      const secretInfo = speakeasy.generateSecret({ name: 'GIRLFIT (' + user.correo + ')' });
      const secret = secretInfo.base32;
      req.session.temp2faSecret = secret; // Guardamos temporalmente hasta que confirme
      
      const imageUrl = await qrcode.toDataURL(secretInfo.otpauth_url);
      
      res.json({ secret, qrCode: imageUrl });
    } catch (error) {
      console.error('2FA Error:', error); res.status(500).json({ error: 'Error generando 2FA' });
    }
  }

  async verifySetup2FA(req, res) {
    try {
      const userId = req.session.userId || (req.session.temp2faUser && req.session.temp2faUser.id);
      if (!userId) return res.status(401).json({ error: 'No autorizado' });
      const { token } = req.body;
      const secret = req.session.temp2faSecret;
      
      if (!secret) return res.status(400).json({ error: 'No hay configuración de 2FA pendiente' });
      
      const isValid = speakeasy.totp.verify({ 
        secret: secret,
        encoding: 'base32',
        token: token
      });
      
      if (!isValid) return res.status(400).json({ error: 'Código inválido' });
      
      // Guardar en DB
      await pool.execute('UPDATE usuarios SET two_factor_secret = ?, two_factor_enabled = 1 WHERE id = ?', [secret, userId]);
      
      // If setting up during login, establish the session now
      if (req.session.temp2faUser && !req.session.userId) {
        req.session.userId = req.session.temp2faUser.id;
        req.session.userNombre = req.session.temp2faUser.nombre;
        req.session.userCorreo = req.session.temp2faUser.correo;
        req.session.userPerfil = req.session.temp2faUser.perfil;
        
        try {
          await pool.execute('INSERT INTO log_ingresos (usuario_id) VALUES (?)', [userId]);
          await bitacoraService.registrar(userId, 'LOGIN', 'Inicio de sesión exitoso (2FA)');
        } catch(e) {}
      }

      req.session.temp2faSecret = undefined;
      
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: 'Error verificando 2FA' });
    }
  }

  
  // Recuperación de Contraseña
  async solicitarRecuperacion(req, res) {
    try {
      const { correo, email } = req.body;
        const targetCorreo = correo || email;
        const [users] = await pool.execute('SELECT id, nombre FROM usuarios WHERE correo = ? AND estado != "Eliminado"', [targetCorreo]);
      if (users.length === 0) return res.status(404).json({ error: 'Correo no registrado' });
      
      const usuario = users[0];
      const codigo = Math.floor(100000 + Math.random() * 900000).toString();
      const expira = new Date(Date.now() + 15 * 60000); // 15 mins
      
      await pool.execute('INSERT INTO codigos_recuperacion (usuario_id, codigo, expira_en) VALUES (?, ?, ?)', [usuario.id, codigo, expira]);
      
      // Enviar correo (Usando Ethereal temporalmente para pruebas sin credenciales reales)
                            const nodemailer = require('nodemailer');
        
        console.log(`[RECUPERACIÓN] El código para ${targetCorreo} es: ${codigo}`);

        // Si hay credenciales reales configuradas, intentamos enviar el correo
        if (process.env.GMAIL_USER && process.env.GMAIL_USER !== 'tu_correo@gmail.com') {
            const transporter = nodemailer.createTransport({
              service: 'gmail',
              auth: { 
                user: process.env.GMAIL_USER, 
                pass: process.env.GMAIL_APP_PASSWORD 
              }
            });
            
            await transporter.sendMail({
              from: '"GIRL FIT Soporte" <' + process.env.GMAIL_USER + '>',
              to: targetCorreo,
              subject: 'GIRL FIT - Código de Recuperación',
              html: `
                <div style="font-family: Arial, sans-serif; padding: 20px; max-width: 600px; margin: auto; border: 1px solid #ddd; border-radius: 10px;">
                  <h2 style="color: #f192b9; text-align: center;">Recuperación de Contraseña</h2>
                  <p>Hola,</p>
                  <p>Has solicitado restablecer tu contraseña. Utiliza el siguiente código de 6 dígitos para continuar:</p>
                  <div style="text-align: center; margin: 30px 0;">
                    <span style="font-size: 32px; font-weight: bold; background: #f8f9fa; padding: 15px 25px; border-radius: 8px; letter-spacing: 5px; color: #333335;">${codigo}</span>
                  </div>
                </div>
              `
            });
        } else {
            console.warn('[RECUPERACIÓN] Simulación de correo exitosa. Configura GMAIL_USER en .env para enviar correos reales.');
        }
      
      // Enviamos el código en modo "desarrollo" para que la UI lo pueda mostrar (útil para pruebas escolares)
      res.json({ success: true, message: 'Código enviado al correo' });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Error procesando solicitud' });
    }
  }

  async verificarCodigo(req, res) {
    try {
      const { correo, email, codigo } = req.body;
        const targetCorreo = correo || email;
      const [users] = await pool.execute('SELECT id FROM usuarios WHERE correo = ? AND estado != "Eliminado"', [targetCorreo]);
      if (users.length === 0) return res.status(404).json({ error: 'Usuario no encontrado' });
      
      const [codes] = await pool.execute('SELECT id, expira_en FROM codigos_recuperacion WHERE usuario_id = ? AND codigo = ? AND usado = 0 ORDER BY id DESC LIMIT 1', [users[0].id, codigo]);
      
      if (codes.length === 0) return res.status(400).json({ error: 'Código inválido o ya usado' });
      if (new Date() > new Date(codes[0].expira_en)) return res.status(400).json({ error: 'Código expirado' });
      
      res.json({ success: true, message: 'Código verificado' });
    } catch (error) {
      res.status(500).json({ error: 'Error verificando código' });
    }
  }

  async resetearContrasena(req, res) {
    try {
      const { correo, email, codigo, nuevaPassword, newPassword } = req.body;
        const passToHash = nuevaPassword || newPassword;
        const targetCorreo = correo || email;
      const [users] = await pool.execute('SELECT id FROM usuarios WHERE correo = ? AND estado != "Eliminado"', [targetCorreo]);
      if (users.length === 0) return res.status(404).json({ error: 'Usuario no encontrado' });
      
      const [codes] = await pool.execute('SELECT id, expira_en FROM codigos_recuperacion WHERE usuario_id = ? AND codigo = ? AND usado = 0 ORDER BY id DESC LIMIT 1', [users[0].id, codigo]);
      
      if (codes.length === 0 || new Date() > new Date(codes[0].expira_en)) return res.status(400).json({ error: 'Código inválido o expirado' });
      
      const bcrypt = require('bcryptjs');
      const hash = await bcrypt.hash(passToHash, 10);
      
      await pool.execute('UPDATE usuarios SET password_hash = ?, intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id = ?', [hash, users[0].id]);
      await pool.execute('UPDATE codigos_recuperacion SET usado = 1 WHERE id = ?', [codes[0].id]);
      
      res.json({ success: true, message: 'Contraseña actualizada' });
    } catch (error) {
      res.status(500).json({ error: 'Error actualizando contraseña' });
    }
  }

  async logout(req, res) {
    req.session.destroy(err => {
      if (err) return res.status(500).json({ error: 'Error al cerrar sesión' });
      res.clearCookie('connect.sid');
      res.json({ success: true, redirect: 'login.html' });
    });
  }

  async getSession(req, res) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    if (req.session.userId) {
      try {
        let rutasPermitidas = [];
        const [perfiles] = await pool.execute('SELECT id FROM perfiles WHERE nombre = ?', [req.session.userPerfil]);
        if (perfiles.length > 0) {
          const [opciones] = await pool.execute(
            'SELECT o.ruta FROM opciones o JOIN perfil_opciones po ON o.id = po.opcion_id WHERE po.perfil_id = ?',
            [perfiles[0].id]
          );
          rutasPermitidas = opciones.map(o => o.ruta);
        }
        
        res.json({
          loggedIn: true,
          user: {
            id: req.session.userId,
            nombre: req.session.userNombre,
            correo: req.session.userCorreo,
            perfil: req.session.userPerfil,
            opciones: rutasPermitidas
          }
        });
      } catch (error) {
        console.error(error);
        res.json({ loggedIn: false });
      }
    } else {
      res.json({ loggedIn: false });
    }
  }
}

module.exports = new AuthController();
