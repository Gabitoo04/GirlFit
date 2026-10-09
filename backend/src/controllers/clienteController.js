const bitacoraService = require('../services/bitacoraService');
const clienteService = require('../services/clienteService');
const clienteRepository = require('../repositories/clienteRepository');
const { diferencias } = require('../services/bitacoraService');
const galeria = require('../services/facial/galeria');
const { validarPatrones, ErrorPatrones } = require('../services/facial/patrones');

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
      await bitacoraService.desdeReq(req, 'CREACION', `Registró a la clienta ${nuevo.nombre} (DNI ${nuevo.documento || 'S/D'})`, { modulo: 'clientes', entidad: 'clientes', entidad_id: nuevo.id });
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
      const previo = await clienteRepository.findById(id);
      const antes = previo ? previo.toJSON() : null;
      const actualizado = await clienteService.actualizarCliente(id, req.body, usuarioSesionId);
      const cambios = diferencias(antes, actualizado.toJSON(), ['documento', 'nombre', 'telefono', 'correo', 'direccion']);
      if (Object.keys(cambios).length) {
        await bitacoraService.desdeReq(req, 'MODIFICACION', `Editó los datos de la clienta ${actualizado.nombre}`, { modulo: 'clientes', entidad: 'clientes', entidad_id: actualizado.id, detalle: cambios });
      }
      galeria.invalidar(); // El nombre que muestra el escáner puede haber cambiado
      res.json({ success: true, data: actualizado });
    } catch (error) {
      if (error.message.includes('pertenece a otro') || error.message.includes('no encontrado') || error.message.includes('obligatorio')) {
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
      const eliminado = await clienteService.eliminarCliente(id, usuarioSesionId);
      await bitacoraService.desdeReq(req, 'ELIMINACION', `Eliminó a la clienta ${eliminado.nombre} (DNI ${eliminado.documento || 'S/D'})`, { modulo: 'clientes', entidad: 'clientes', entidad_id: eliminado.id });
      galeria.invalidar(); // Una clienta eliminada deja de ser reconocida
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
      const id = parseInt(req.params.id, 10);
      const { patrones } = req.body;
      const { modelo } = await validarPatrones(patrones, id);
      const { pool } = require('../config/db');
      for (const desc of patrones) {
        await pool.execute('INSERT INTO patrones_faciales (cliente_id, modelo, descriptor_json) VALUES (?, ?, ?)', [id, modelo, JSON.stringify(desc)]);
      }
      galeria.invalidar();
      await bitacoraService.registrar(req.session.userId, 'MODIFICACION', `Registró ${patrones.length} patrones faciales del cliente #${id}`);
      res.json({ success: true });
    } catch (e) {
      if (e instanceof ErrorPatrones) return res.status(e.status).json({ error: e.message });
      console.error(e);
      res.status(500).json({ error: 'Error guardando patrones' });
    }
  }

  async borrarPatrones(req, res) {
    try {
      const { id } = req.params;
      const { pool } = require('../config/db');
      await pool.execute('DELETE FROM patrones_faciales WHERE cliente_id = ?', [id]);
      galeria.invalidar();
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
      res.json({ success: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: 'Error borrando huellas' });
    }
    }

  async agregarHuellaSimulada(req, res) {
    try {
      const { id } = req.params;
      const { pool } = require("../config/db");
      await pool.execute(
        "INSERT INTO credenciales_huella_clientes (cliente_id, credential_id, public_key, transports) VALUES (?, ?, ?, ?)",
        [id, "HUELLA_MANUAL_" + Date.now(), "simulated_key_not_webauthn", "usb"]
      );
      res.json({ success: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error registrando huella" });
    }
  }
}

module.exports = new ClienteController();

