const bitacoraService = require('../../services/bitacoraService');
const perfilRepository = require('../../repositories/perfilRepository');
const perfilService = require('../../services/perfilService');

class PerfilController {
  async listar(req, res) {
    try {
      const perfiles = await perfilService.obtenerPerfiles();
      res.json(perfiles);
    } catch (e) {
      if (e.status) return res.status(e.status).json({ error: e.message }); // AppError (permisos, no encontrado)
      res.status(500).json({ error: 'Error obteniendo perfiles' });
    }
  }

  async listarOpciones(req, res) {
    try {
      const opciones = await perfilService.obtenerOpciones();
      res.json(opciones);
    } catch (e) {
      if (e.status) return res.status(e.status).json({ error: e.message }); // AppError (permisos, no encontrado)
      res.status(500).json({ error: 'Error obteniendo opciones' });
    }
  }

  async crear(req, res) {
    try {
      const nuevo = await perfilService.crearPerfil(req.body, req.session.userPerfil);
      await bitacoraService.desdeReq(req, 'CREACION', `Creó el perfil ${nuevo.nombre} con ${(nuevo.opciones || []).length} módulo(s)`, { modulo: 'perfiles', entidad: 'perfiles', entidad_id: nuevo.id, detalle: { modulos: (nuevo.opciones || []).map(o => o.ruta) } });
      res.status(201).json({ success: true, data: nuevo });
    } catch (e) {
      if (e.status) return res.status(e.status).json({ error: e.message }); // AppError (permisos, no encontrado)
      if (e.message.includes('ya existe')) return res.status(400).json({ error: e.message });
      res.status(500).json({ error: 'Error creando perfil' });
    }
  }

  async actualizar(req, res) {
    try {
      const previo = await perfilRepository.findById(req.params.id);
      const rutasAntes = previo ? (previo.opciones || []).map(o => o.ruta) : [];
      const actualizado = await perfilService.actualizarPerfil(req.params.id, req.body, req.session.userPerfil);
      const rutasDespues = (actualizado.opciones || []).map(o => o.ruta);
      const detalle = { modulos_agregados: rutasDespues.filter(r => !rutasAntes.includes(r)), modulos_quitados: rutasAntes.filter(r => !rutasDespues.includes(r)) };
      if (previo && previo.nombre !== actualizado.nombre) detalle.nombre = { antes: previo.nombre, despues: actualizado.nombre };
      await bitacoraService.desdeReq(req, 'MODIFICACION', `Editó los permisos del perfil ${actualizado.nombre}`, { modulo: 'perfiles', entidad: 'perfiles', entidad_id: actualizado.id, detalle });
      res.json({ success: true, data: actualizado });
    } catch (e) {
      if (e.status) return res.status(e.status).json({ error: e.message }); // AppError (permisos, no encontrado)
      if (e.message.includes('uso')) return res.status(400).json({ error: e.message });
      res.status(500).json({ error: 'Error actualizando perfil' });
    }
  }

  async eliminar(req, res) {
    try {
      const perfil = await perfilRepository.findById(req.params.id);
      await perfilService.eliminarPerfil(req.params.id, req.session.userPerfil);
      await bitacoraService.desdeReq(req, 'ELIMINACION', `Eliminó el perfil ${perfil ? perfil.nombre : '#' + req.params.id}`, { modulo: 'perfiles', entidad: 'perfiles', entidad_id: Number(req.params.id) });
      res.json({ success: true });
    } catch (e) {
      if (e.status) return res.status(e.status).json({ error: e.message }); // AppError (permisos, no encontrado)
      if (e.message.includes('Administrador')) {
        return res.status(403).json({ error: e.message });
      }
      res.status(500).json({ error: 'Error eliminando perfil' });
    }
  }
}

module.exports = new PerfilController();
