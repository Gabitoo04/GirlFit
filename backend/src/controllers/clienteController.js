const bitacoraService = require('../services/bitacoraService');
const clienteService = require('../services/clienteService');

class ClienteController {
  async listar(req, res) {
    try {
      const clientes = await clienteService.obtenerClientes();
      res.json(clientes);
    } catch (error) {
      console.error('[ClienteController] listar error:', error);
      res.status(500).json({ error: 'Error interno del servidor al obtener clientes' });
    }
  }

  async crear(req, res) {
    try {
      const usuarioSesionId = req.session ? req.session.userId : null;
      const nuevo = await clienteService.crearCliente(req.body, usuarioSesionId);
      res.status(201).json({ success: true, data: nuevo });
    } catch (error) {
      if (error.message.includes('ya se encuentra registrado')) {
        return res.status(400).json({ error: error.message });
      }
      console.error('[ClienteController] crear error:', error);
      res.status(500).json({ error: 'Error interno al crear cliente' });
    }
  }

  async actualizar(req, res) {
    try {
      const { id } = req.params;
      const usuarioSesionId = req.session ? req.session.userId : null;
      const actualizado = await clienteService.actualizarCliente(id, req.body, usuarioSesionId);
      res.json({ success: true, data: actualizado });
    } catch (error) {
      if (error.message.includes('pertenece a otro') || error.message.includes('no encontrado')) {
        return res.status(400).json({ error: error.message });
      }
      console.error('[ClienteController] actualizar error:', error);
      res.status(500).json({ error: 'Error interno al actualizar cliente' });
    }
  }

  async eliminar(req, res) {
    try {
      const { id } = req.params;
      const usuarioSesionId = req.session ? req.session.userId : null;
      await clienteService.eliminarCliente(id, usuarioSesionId);
      res.json({ success: true });
    } catch (error) {
      if (error.message.includes('no encontrado')) {
        return res.status(404).json({ error: error.message });
      }
      console.error('[ClienteController] eliminar error:', error);
      res.status(500).json({ error: 'Error interno al eliminar cliente' });
    }
  }

  async agregarPatrones(req, res) {
    try {
      const { id } = req.params;
      const { patrones } = req.body;
      const { pool } = require('../config/db');
      for (const desc of patrones) {
        await pool.execute('INSERT INTO patrones_faciales (cliente_id, descriptor_json) VALUES (?, ?)', [id, JSON.stringify(desc)]);
      }
      res.json({ success: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Error guardando patrones' });
    }
  }

  async borrarPatrones(req, res) {
    try {
      const { id } = req.params;
      const { pool } = require('../config/db');
      await pool.execute('DELETE FROM patrones_faciales WHERE cliente_id = ?', [id]);
      res.json({ success: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Error borrando patrones' });
    }
  }

  async borrarHuellas(req, res) {
    try {
      const { id } = req.params;
      const { pool } = require('../config/db');
      await pool.execute('DELETE FROM credenciales_huella_clientes WHERE cliente_id = ?', [id]);
      await pool.execute('DELETE FROM credenciales_biometricas WHERE cliente_id = ?', [id]);
      res.json({ success: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Error borrando huellas' });
    }
  }
}

module.exports = new ClienteController();
