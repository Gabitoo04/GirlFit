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
      
      if (usuario.two_factor_enabled) {
        req.session.temp2faUser = usuario;
        return res.json({ requires2FA: true });
      } else {
        // Enforce 2FA setup on first login
        req.session.temp2faUser = usuario;
        return res.json({ requires2FASetup: true });
      }
    } catch (error) {
      if (error.message.includes('Credenciales')) {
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

  async logout(req, res) {
    req.session.destroy(err => {
      if (err) return res.status(500).json({ error: 'Error al cerrar sesión' });
      res.clearCookie('connect.sid');
      res.json({ success: true, redirect: 'login.html' });
    });
  }

  async getSession(req, res) {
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
