const bitacoraService = require('../services/bitacoraService');
const authService = require('../services/authService');
const { pool } = require('../config/db');
const speakeasy = require('speakeasy');
const qrcode = require('qrcode');
const usuarioRepository = require('../repositories/usuarioRepository');
const { obtenerRutasPerfil } = require('../middlewares/authMiddleware');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

// Nueva sesión al autenticarse: un ID de sesión fijado antes del login (session fixation) queda inválido
function iniciarSesion(req, usuario) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.session.userId = usuario.id;
      req.session.userNombre = usuario.nombre;
      req.session.userCorreo = usuario.correo;
      req.session.userPerfil = usuario.perfil;
      req.session.save((e) => (e ? reject(e) : resolve()));
    });
  });
}

const MAX_INTENTOS_CODIGO = 5;
const RESPUESTA_CODIGO_INVALIDO = 'Código inválido o expirado. Solicita uno nuevo si es necesario.';

// Valida el código de recuperación del correo. Cada fallo suma un intento; al 5.º el código queda inutilizado.
// Siempre responde lo mismo si el correo no existe, para no revelar qué cuentas hay.
async function validarCodigoRecuperacion(correo, codigo, consumir) {
  const [users] = await pool.execute('SELECT id FROM usuarios WHERE correo = ? AND estado = "Activo"', [String(correo || '')]);
  if (users.length === 0) return { ok: false };
  const [codes] = await pool.execute(
    'SELECT id, codigo, intentos FROM codigos_recuperacion WHERE usuario_id = ? AND usado = 0 AND expira_en > NOW() ORDER BY id DESC LIMIT 1',
    [users[0].id]
  );
  if (codes.length === 0) return { ok: false };
  const c = codes[0];
  const ingresado = Buffer.from(String(codigo || '').padEnd(6).slice(0, 6));
  const esperado = Buffer.from(c.codigo.padEnd(6));
  if (!crypto.timingSafeEqual(ingresado, esperado)) {
    const intentos = c.intentos + 1;
    await pool.execute('UPDATE codigos_recuperacion SET intentos = ?, usado = ? WHERE id = ?', [intentos, intentos >= MAX_INTENTOS_CODIGO ? 1 : 0, c.id]);
    return { ok: false, restantes: Math.max(0, MAX_INTENTOS_CODIGO - intentos) };
  }
  if (consumir) await pool.execute('UPDATE codigos_recuperacion SET usado = 1 WHERE id = ?', [c.id]);
  return { ok: true, usuarioId: users[0].id };
}

class AuthController {
  async login(req, res) {
    try {
      const correo = req.body.correo || req.body.email;
      const { password } = req.body;

      const usuario = await authService.login(correo, password);

        // Establecer sesión inmediatamente (2FA desactivado por solicitud del docente)
        await iniciarSesion(req, usuario);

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
      
      // Establecer sesión (nueva, descarta la temporal del 2FA)
      await iniciarSesion(req, tempUser);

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
        await iniciarSesion(req, req.session.temp2faUser);
        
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
  // Responde SIEMPRE lo mismo (exista o no el correo) para no revelar qué cuentas existen.
  async solicitarRecuperacion(req, res) {
    const RESPUESTA = { success: true, message: 'Si el correo está registrado, recibirás un código en unos minutos.' };
    try {
      const targetCorreo = String(req.body.correo || req.body.email || '').trim();
      const [users] = await pool.execute('SELECT id, nombre FROM usuarios WHERE correo = ? AND estado = "Activo"', [targetCorreo]);
      if (users.length === 0) return res.json(RESPUESTA);
      const usuario = users[0];

      // Máximo un código por minuto por cuenta (evita llenar el correo de la víctima)
      const [recientes] = await pool.execute(
        'SELECT id FROM codigos_recuperacion WHERE usuario_id = ? AND creado_en > (NOW() - INTERVAL 1 MINUTE) LIMIT 1', [usuario.id]
      );
      if (recientes.length > 0) return res.json(RESPUESTA);

      // Código nuevo, aleatorio criptográficamente; los anteriores dejan de valer
      const codigo = String(crypto.randomInt(100000, 1000000));
      await pool.execute('UPDATE codigos_recuperacion SET usado = 1 WHERE usuario_id = ? AND usado = 0', [usuario.id]);
      await pool.execute('INSERT INTO codigos_recuperacion (usuario_id, codigo, expira_en) VALUES (?, ?, NOW() + INTERVAL 15 MINUTE)', [usuario.id, codigo]);

      if (process.env.GMAIL_USER && process.env.GMAIL_USER !== 'tu_correo@gmail.com') {
        const nodemailer = require('nodemailer');
        const transporter = nodemailer.createTransport({
          service: 'gmail',
          auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD }
        });
        await transporter.sendMail({
          from: '"GIRL FIT Soporte" <' + process.env.GMAIL_USER + '>',
          to: targetCorreo,
          subject: 'GIRL FIT - Código de Recuperación',
          html: `
            <div style="font-family: Arial, sans-serif; padding: 20px; max-width: 600px; margin: auto; border: 1px solid #ddd; border-radius: 10px;">
              <h2 style="color: #f192b9; text-align: center;">Recuperación de Contraseña</h2>
              <p>Hola,</p>
              <p>Has solicitado restablecer tu contraseña. Utiliza el siguiente código de 6 dígitos (válido por 15 minutos):</p>
              <div style="text-align: center; margin: 30px 0;">
                <span style="font-size: 32px; font-weight: bold; background: #f8f9fa; padding: 15px 25px; border-radius: 8px; letter-spacing: 5px; color: #333335;">${codigo}</span>
              </div>
              <p style="color: #888; font-size: 13px;">Si no fuiste tú, ignora este correo: tu contraseña no cambiará.</p>
            </div>
          `
        });
      } else {
        // Solo sin correo configurado (desarrollo): el código se ve en la consola del servidor
        console.warn(`[RECUPERACIÓN] Sin GMAIL_USER configurado. Código para ${targetCorreo}: ${codigo}`);
      }
      await bitacoraService.registrar(usuario.id, 'RECUPERACION', 'Solicitó código de recuperación de contraseña', { modulo: 'auth', entidad: 'usuarios', entidad_id: usuario.id, ip: req.ip });
      res.json(RESPUESTA);
    } catch (error) {
      console.error('[AuthController] recuperación:', error);
      res.status(500).json({ error: 'Error procesando solicitud' });
    }
  }

  async verificarCodigo(req, res) {
    try {
      const r = await validarCodigoRecuperacion(req.body.correo || req.body.email, req.body.codigo, false);
      if (!r.ok) {
        const extra = r.restantes !== undefined ? (r.restantes > 0 ? ` Te quedan ${r.restantes} intento(s).` : ' Se agotaron los intentos: solicita un código nuevo.') : '';
        return res.status(400).json({ error: RESPUESTA_CODIGO_INVALIDO + extra });
      }
      res.json({ success: true, message: 'Código verificado' });
    } catch (error) {
      console.error('[AuthController] verificar código:', error);
      res.status(500).json({ error: 'Error verificando código' });
    }
  }

  async resetearContrasena(req, res) {
    try {
      const nueva = String(req.body.nuevaPassword || req.body.newPassword || '');
      if (nueva.length < 8 || !/[A-Za-z]/.test(nueva) || !/[0-9]/.test(nueva)) {
        return res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres, con letras y números.' });
      }
      const r = await validarCodigoRecuperacion(req.body.correo || req.body.email, req.body.codigo, true);
      if (!r.ok) return res.status(400).json({ error: RESPUESTA_CODIGO_INVALIDO });

      const hash = await bcrypt.hash(nueva, 10);
      await pool.execute('UPDATE usuarios SET password_hash = ?, intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id = ?', [hash, r.usuarioId]);
      await bitacoraService.registrar(r.usuarioId, 'RECUPERACION', 'Restableció su contraseña con código de recuperación', { modulo: 'auth', entidad: 'usuarios', entidad_id: r.usuarioId, ip: req.ip });
      res.json({ success: true, message: 'Contraseña actualizada' });
    } catch (error) {
      console.error('[AuthController] reset contraseña:', error);
      res.status(500).json({ error: 'Error actualizando contraseña' });
    }
  }

  async logout(req, res) {
    req.session.destroy(err => {
      if (err) return res.status(500).json({ error: 'Error al cerrar sesión' });
      res.clearCookie('girlfit.sid');
      res.json({ success: true, redirect: 'login.html' });
    });
  }

  async getSession(req, res) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    if (req.session.userId) {
      try {
        // Misma fuente que usa el backend para autorizar (perfil y opciones activos)
        const rutasPermitidas = [...await obtenerRutasPerfil(req.session.userPerfil)];
        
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
