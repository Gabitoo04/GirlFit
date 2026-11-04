const bitacoraService = require('../../services/bitacoraService');
const { diferencias } = require('../../services/bitacoraService');
const usuarioRepository = require('../../repositories/usuarioRepository');
const usuarioService = require('../../services/usuarioService');

class UsuarioController {
  async listar(req, res) {
    try {
      const usuarios = await usuarioService.obtenerUsuarios();
      res.json(usuarios);
    } catch (error) {
      console.error('[UsuarioController] listar error:', error);
      res.status(500).json({ error: 'Error obteniendo usuarios' });
    }
  }

  async crear(req, res, next) {
    try {
      const nuevo = await usuarioService.crearUsuario(req.body, req.session.userId);
      // Omitir el hash en la respuesta
      const { password_hash, ...seguro } = nuevo.toJSON();
      await bitacoraService.desdeReq(req, 'CREACION', `Creó el usuario del staff ${seguro.nombre} (${seguro.correo}) con perfil ${seguro.perfil}`, { modulo: 'usuarios', entidad: 'usuarios', entidad_id: seguro.id });
      res.status(201).json({ success: true, data: seguro });
    } catch (error) {
      next(error);
    }
  }

  async actualizar(req, res, next) {
    try {
      const previo = await usuarioRepository.findById(req.params.id);
      const antes = previo ? previo.toJSON() : null;
      const actualizado = await usuarioService.actualizarUsuario(req.params.id, req.body, req.session.userId);
      const { password_hash, ...seguro } = actualizado.toJSON();
      const cambios = diferencias(antes, seguro, ['nombre', 'correo', 'perfil', 'dni', 'celular', 'estado', 'contrato_planta']);
      if (req.body.password && req.body.password.trim()) cambios.password = 'cambiada';
      if (Object.keys(cambios).length) {
        await bitacoraService.desdeReq(req, 'MODIFICACION', `Editó el usuario del staff ${seguro.nombre}`, { modulo: 'usuarios', entidad: 'usuarios', entidad_id: seguro.id, detalle: cambios });
      }
      res.json({ success: true, data: seguro });
    } catch (error) {
      next(error);
    }
  }

  async eliminar(req, res, next) {
    try {
      const eliminado = await usuarioService.eliminarUsuario(req.params.id, req.session.userId);
      await bitacoraService.desdeReq(req, 'ELIMINACION', `Eliminó el usuario del staff ${eliminado.nombre} (${eliminado.correo})`, { modulo: 'usuarios', entidad: 'usuarios', entidad_id: eliminado.id });
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new UsuarioController();
