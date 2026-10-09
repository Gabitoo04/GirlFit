const usuarioService = require('../services/usuarioService');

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

  async crear(req, res) {
    try {
      const nuevo = await usuarioService.crearUsuario(req.body, req.session.userId);
      // Omitir el hash en la respuesta
      const { password_hash, ...seguro } = nuevo.toJSON();
      res.status(201).json({ success: true, data: seguro });
    } catch (error) {
      if (error.message.includes('registrado')) {
        return res.status(400).json({ error: error.message });
      }
      console.error('[UsuarioController] crear error:', error);
      res.status(500).json({ error: 'Error creando usuario' });
    }
  }

  async actualizar(req, res) {
    try {
      const actualizado = await usuarioService.actualizarUsuario(req.params.id, req.body, req.session.userId);
      const { password_hash, ...seguro } = actualizado.toJSON();
      res.json({ success: true, data: seguro });
    } catch (error) {
      if (error.message.includes('pertenece') || error.message.includes('encontrado') || error.message.includes('registrado')) {
        return res.status(400).json({ error: error.message });
      }
      console.error('[UsuarioController] actualizar error:', error);
      res.status(500).json({ error: 'Error actualizando usuario' });
    }
  }

  async eliminar(req, res) {
    try {
      await usuarioService.eliminarUsuario(req.params.id, req.session.userId);
      res.json({ success: true });
    } catch (error) {
      if (error.message.includes('No puedes eliminar')) {
        return res.status(403).json({ error: error.message });
      }
      if (error.message.includes('encontrado')) {
        return res.status(404).json({ error: error.message });
      }
      console.error('[UsuarioController] eliminar error:', error);
      res.status(500).json({ error: 'Error eliminando usuario' });
    }
  }
}

module.exports = new UsuarioController();
