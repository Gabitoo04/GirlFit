const bitacoraService = require('../services/bitacoraService');
const clienteService = require('../services/clienteService');
const clienteRepository = require('../repositories/clienteRepository');
const { diferencias } = require('../services/bitacoraService');
const galeria = require('../services/facial/galeria');
const { validarPatrones } = require('../services/facial/patrones');
const consentimiento = require('../services/consentimientoService');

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

  async crear(req, res, next) {
    try {
      const usuarioSesionId = req.session ? req.session.userId : null;
      const nuevo = await clienteService.crearCliente(req.body, usuarioSesionId);
      await bitacoraService.desdeReq(req, 'CREACION', `Registró a la clienta ${nuevo.nombre} (DNI ${nuevo.documento || 'S/D'})`, { modulo: 'clientes', entidad: 'clientes', entidad_id: nuevo.id });
      res.status(201).json({ success: true, data: nuevo });
    } catch (error) {
      next(error); // validaciones (AppError) y duplicados: manejador central
    }
  }

  async actualizar(req, res, next) {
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
      next(error);
    }
  }

  async eliminar(req, res, next) {
    try {
      const { id } = req.params;
      const usuarioSesionId = req.session ? req.session.userId : null;
      const eliminado = await clienteService.eliminarCliente(id, usuarioSesionId);
      // Ya no es socia: sus datos biométricos se borran (minimización, Ley 29733)
      const bio = await consentimiento.revocar(eliminado.id, 'Clienta eliminada', { usuarioId: usuarioSesionId, ip: req.ip, interno: true });
      const extras = [];
      if (eliminado.membresiasCanceladas.length) extras.push(`${eliminado.membresiasCanceladas.length} membresía(s) activa(s) cancelada(s)`);
      if (bio.patrones || bio.huellas) extras.push(`biometría borrada (${bio.patrones} patrón/es, ${bio.huellas} huella/s)`);
      await bitacoraService.desdeReq(req, 'ELIMINACION', `Eliminó a la clienta ${eliminado.nombre} (DNI ${eliminado.documento || 'S/D'})${extras.length ? ' · ' + extras.join(', ') : ''}`,
        { modulo: 'clientes', entidad: 'clientes', entidad_id: eliminado.id, detalle: { membresias_canceladas: eliminado.membresiasCanceladas, patrones_borrados: bio.patrones, huellas_borradas: bio.huellas } });
      galeria.invalidar(); // Una clienta eliminada deja de ser reconocida
      res.json({ success: true, membresiasCanceladas: eliminado.membresiasCanceladas.length });
    } catch (error) {
      next(error);
    }
  }

  async agregarPatrones(req, res, next) {
    try {
      const id = parseInt(req.params.id, 10);
      const c = await consentimiento.exigirVigente(id);
      const { patrones } = req.body;
      const { modelo } = await validarPatrones(patrones, id);
      const { pool } = require('../config/db');
      for (const desc of patrones) {
        await pool.execute('INSERT INTO patrones_faciales (cliente_id, modelo, descriptor_json) VALUES (?, ?, ?)', [id, modelo, JSON.stringify(desc)]);
      }
      galeria.invalidar();
      await bitacoraService.desdeReq(req, 'MODIFICACION', `Registró ${patrones.length} patrones faciales de ${c.nombre}`, { modulo: 'clientes', entidad: 'clientes', entidad_id: id });
      res.json({ success: true });
    } catch (e) {
      next(e); // ErrorPatrones y AppError traen su código
    }
  }

  async borrarPatrones(req, res, next) {
    try {
      const { id } = req.params;
      const { pool } = require('../config/db');
      const [r] = await pool.execute('DELETE FROM patrones_faciales WHERE cliente_id = ?', [id]);
      galeria.invalidar();
      if (r.affectedRows) await bitacoraService.desdeReq(req, 'ELIMINACION', `Borró ${r.affectedRows} patrón/es facial/es de la clienta #${id}`, { modulo: 'clientes', entidad: 'clientes', entidad_id: Number(id) });
      res.json({ success: true });
    } catch (e) {
      next(e);
    }
  }

  async borrarHuellas(req, res, next) {
    try {
      const { id } = req.params;
      const { pool } = require('../config/db');
      const [r] = await pool.execute('DELETE FROM credenciales_huella_clientes WHERE cliente_id = ?', [id]);
      if (r.affectedRows) await bitacoraService.desdeReq(req, 'ELIMINACION', `Borró ${r.affectedRows} huella/s de la clienta #${id}`, { modulo: 'clientes', entidad: 'clientes', entidad_id: Number(id) });
      res.json({ success: true });
    } catch (e) {
      next(e);
    }
  }

  async agregarHuellaSimulada(req, res, next) {
    try {
      const { id } = req.params;
      const c = await consentimiento.exigirVigente(id);
      const { pool } = require('../config/db');
      await pool.execute(
        'INSERT INTO credenciales_huella_clientes (cliente_id, credential_id, public_key, transports) VALUES (?, ?, ?, ?)',
        [id, 'HUELLA_MANUAL_' + Date.now(), 'simulated_key_not_webauthn', 'usb']
      );
      await bitacoraService.desdeReq(req, 'MODIFICACION', `Registró una huella (simulada) de ${c.nombre}`, { modulo: 'clientes', entidad: 'clientes', entidad_id: Number(id) });
      res.json({ success: true });
    } catch (e) {
      next(e);
    }
  }

  // ---------- Verificación del correo (recepción) ----------
  // POST /api/clientes/:id/correo/codigo -> envía el código al correo registrado de la clienta
  async enviarCodigoCorreo(req, res, next) {
    try {
      const c = await clienteRepository.findById(req.params.id);
      if (!c || c.estado === 'Eliminado') return res.status(404).json({ error: 'Clienta no encontrada.' });
      if (!c.correo) return res.status(400).json({ error: 'La clienta no tiene correo registrado. Edítala primero.' });
      res.json(await require('../services/verificacionCorreoService').solicitar(c.correo, req.ip));
    } catch (e) { next(e); }
  }

  // POST /api/clientes/:id/correo/verificar { codigo }
  async verificarCorreo(req, res, next) {
    try {
      const c = await clienteRepository.findById(req.params.id);
      if (!c || !c.correo) return res.status(404).json({ error: 'Clienta no encontrada o sin correo.' });
      const servicio = require('../services/verificacionCorreoService');
      await servicio.verificar(c.correo, (req.body || {}).codigo);
      await servicio.marcarCliente(c.id, c.correo);
      await bitacoraService.desdeReq(req, 'MODIFICACION', `Verificó el correo de ${c.nombre} (${c.correo})`, { modulo: 'clientes', entidad: 'clientes', entidad_id: c.id });
      res.json({ success: true });
    } catch (e) { next(e); }
  }

  // ---------- Consentimiento biométrico ----------
  textoConsentimiento(req, res) {
    res.json({ version: consentimiento.VERSION, mayoria_edad: consentimiento.MAYORIA_EDAD, parentescos: consentimiento.PARENTESCOS, texto: consentimiento.TEXTO, texto_menor: consentimiento.TEXTO_MENOR });
  }

  async historialConsentimiento(req, res, next) {
    try {
      res.json(await consentimiento.historial(req.params.id));
    } catch (e) { next(e); }
  }

  // POST /api/clientes/:id/consentimiento { acepta, fecha_nacimiento, apoderado_* }
  async otorgarConsentimiento(req, res, next) {
    try {
      const r = await consentimiento.otorgar(req.params.id, req.body || {}, { usuarioId: req.session.userId, ip: req.ip });
      await bitacoraService.desdeReq(req, 'CONSENTIMIENTO',
        `Registró el consentimiento biométrico de ${r.cliente.nombre} (${r.edad} años)${r.esMenor ? ` otorgado por su ${r.apoderado.parentesco.toLowerCase()} ${r.apoderado.nombre} (DNI ${r.apoderado.documento})` : ''}`,
        { modulo: 'clientes', entidad: 'clientes', entidad_id: r.cliente.id, detalle: { version: consentimiento.VERSION, es_menor: r.esMenor, edad: r.edad } });
      galeria.invalidar(); // sus patrones existentes vuelven a reconocerse
      res.json({ success: true, edad: r.edad, es_menor: r.esMenor });
    } catch (e) { next(e); }
  }

  // POST /api/clientes/:id/consentimiento/revocar { motivo }
  async revocarConsentimiento(req, res, next) {
    try {
      const r = await consentimiento.revocar(req.params.id, req.body && req.body.motivo, { usuarioId: req.session.userId, ip: req.ip });
      await bitacoraService.desdeReq(req, 'CONSENTIMIENTO',
        `Revocó el consentimiento biométrico de ${r.cliente.nombre}: se borraron ${r.patrones} patrón/es facial/es y ${r.huellas} huella/s. Motivo: ${String(req.body.motivo).trim()}`,
        { modulo: 'clientes', entidad: 'clientes', entidad_id: r.cliente.id, detalle: { patrones_borrados: r.patrones, huellas_borradas: r.huellas } });
      res.json({ success: true, patrones: r.patrones, huellas: r.huellas });
    } catch (e) { next(e); }
  }
}

module.exports = new ClienteController();

