const bitacoraService = require('../../services/bitacoraService');
const authService = require('../../services/authService');
const recuperacionService = require('../../services/recuperacionService');
const { obtenerRutasPerfil } = require('../../middlewares/authMiddleware');

// Nueva sesión al autenticarse: un ID de sesión fijado antes del login (session fixation) queda inválido
function iniciarSesion(req, usuario) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.session.userId = usuario.id;
      req.session.userNombre = usuario.nombre;
      req.session.userCorreo = usuario.correo;
      req.session.userPerfil = usuario.perfil;
      req.session.sello = usuario.sello; // si la contraseña cambia, esta sesión se cierra (sesionVigente.js)
      req.session.save((e) => (e ? reject(e) : resolve()));
    });
  });
}

class AuthController {
  async login(req, res, next) {
    try {
      const correo = req.body && (req.body.correo || req.body.email), password = req.body && req.body.password;
      // Un objeto o una lista en vez de texto ({"$gt": ""}) no llega a la base de datos
      if (typeof correo !== 'string' || typeof password !== 'string' || !correo.trim() || !password) {
        return res.status(400).json({ error: 'Escribe tu correo y tu contraseña.' });
      }
      const usuario = await authService.login(correo.trim(), password, req.ip);
      // Sesión directa: la verificación en dos pasos en el login se descartó
      await iniciarSesion(req, usuario);
      await bitacoraService.registrar(usuario.id, 'LOGIN', 'Inicio de sesión exitoso', { modulo: 'auth', entidad: 'usuarios', entidad_id: usuario.id, ip: req.ip });
      res.json({ success: true, redirect: 'dashboard.html' });
    } catch (error) {
      next(error); // credenciales inválidas o bloqueo: 401 (AppError)
    }
  }

  // Recuperación de contraseña: responde SIEMPRE lo mismo (exista o no el correo)
  async solicitarRecuperacion(req, res, next) {
    try {
      await recuperacionService.solicitar(req.body.correo || req.body.email, req.ip);
      res.json({ success: true, message: 'Si el correo está registrado, recibirás un código en unos minutos.' });
    } catch (error) {
      next(error);
    }
  }

  async verificarCodigo(req, res, next) {
    try {
      await recuperacionService.validar(req.body.correo || req.body.email, req.body.codigo, false);
      res.json({ success: true, message: 'Código verificado' });
    } catch (error) {
      next(error);
    }
  }

  async resetearContrasena(req, res, next) {
    try {
      await recuperacionService.restablecer(req.body.correo || req.body.email, req.body.codigo, req.body.nuevaPassword || req.body.newPassword, req.ip);
      res.json({ success: true, message: 'Contraseña actualizada' });
    } catch (error) {
      next(error);
    }
  }

  async logout(req, res) {
    if (req.session && req.session.userId) {
      await bitacoraService.registrar(req.session.userId, 'LOGOUT', 'Cerró sesión', { modulo: 'auth', entidad: 'usuarios', entidad_id: req.session.userId, ip: req.ip });
    }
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
        // Avatar: la foto de perfil (versión para que el navegador no muestre una vieja)
        const [[f]] = await require('../../config/db').pool.query('SELECT foto IS NOT NULL AS tiene_foto, foto_version, genero FROM usuarios WHERE id = ?', [req.session.userId]);
        
        res.json({
          loggedIn: true,
          user: {
            id: req.session.userId,
            nombre: req.session.userNombre,
            correo: req.session.userCorreo,
            perfil: req.session.userPerfil,
            genero: f ? f.genero : 'Femenino', // para decir "Entrenador" o "Entrenadora"
            opciones: rutasPermitidas,
            foto: f && f.tiene_foto ? `/api/mi-perfil/foto/${req.session.userId}?v=${f.foto_version}` : null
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
