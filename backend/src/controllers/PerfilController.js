const perfilService = require('../services/PerfilService');

class PerfilController {
  async listar(req, res) {
    try {
      const perfiles = await perfilService.obtenerPerfiles();
      res.json(perfiles);
    } catch (e) {
      res.status(500).json({ error: 'Error obteniendo perfiles' });
    }
  }

  async listarOpciones(req, res) {
    try {
      const opciones = await perfilService.obtenerOpciones();
      res.json(opciones);
    } catch (e) {
      res.status(500).json({ error: 'Error obteniendo opciones' });
    }
  }

  async crear(req, res) {
    try {
      const nuevo = await perfilService.crearPerfil(req.body);
      res.status(201).json({ success: true, data: nuevo });
    } catch (e) {
      if (e.message.includes('ya existe')) return res.status(400).json({ error: e.message });
      res.status(500).json({ error: 'Error creando perfil' });
    }
  }

  async actualizar(req, res) {
    try {
      const actualizado = await perfilService.actualizarPerfil(req.params.id, req.body);
      res.json({ success: true, data: actualizado });
    } catch (e) {
      if (e.message.includes('uso')) return res.status(400).json({ error: e.message });
      res.status(500).json({ error: 'Error actualizando perfil' });
    }
  }

  async eliminar(req, res) {
    try {
      await perfilService.eliminarPerfil(req.params.id);
      res.json({ success: true });
    } catch (e) {
      if (e.message.includes('Administrador')) {
        return res.status(403).json({ error: e.message });
      }
      res.status(500).json({ error: 'Error eliminando perfil' });
    }
  }
}

module.exports = new PerfilController();
