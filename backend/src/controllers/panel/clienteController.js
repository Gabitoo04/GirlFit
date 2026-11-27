// Clientas: recibe la petición, llama al servicio y registra la acción en la bitácora
const bitacoraService = require('../../services/bitacoraService');
const clienteService = require('../../services/clienteService');
const biometria = require('../../services/biometriaService');
const consentimiento = require('../../services/consentimientoService');
const huella = require('../../services/huellaService');
const huellaWeb = require('./huellaController');
const { AppError } = require('../../utils/errores');

const registro = (req, accion, texto, id, detalle) =>
  bitacoraService.desdeReq(req, accion, texto, { modulo: 'clientes', entidad: 'clientes', entidad_id: Number(id), ...(detalle ? { detalle } : {}) });

class ClienteController {
  async listar(req, res, next) {
    try {
      res.json(await clienteService.obtenerClientes(req.query));
    } catch (error) {
      next(error);
    }
  }

  async crear(req, res, next) {
    try {
      const nuevo = await clienteService.crearCliente(req.body);
      await registro(req, 'CREACION', `Registró a la clienta ${nuevo.nombre} (DNI ${nuevo.documento || 'S/D'})`, nuevo.id);
      res.status(201).json({ success: true, data: nuevo });
    } catch (error) {
      next(error);
    }
  }

  async actualizar(req, res, next) {
    try {
      const { cliente, cambios } = await clienteService.actualizarCliente(req.params.id, req.body);
      if (Object.keys(cambios).length) await registro(req, 'MODIFICACION', `Editó los datos de la clienta ${cliente.nombre}`, cliente.id, cambios);
      res.json({ success: true, data: cliente });
    } catch (error) {
      next(error);
    }
  }

  async eliminar(req, res, next) {
    try {
      const { cliente, membresiasCanceladas, biometria: bio } = await clienteService.eliminarCliente(req.params.id, { usuarioId: req.session.userId, ip: req.ip });
      const extras = [];
      if (membresiasCanceladas.length) extras.push(`${membresiasCanceladas.length} membresía(s) activa(s) cancelada(s)`);
      if (bio.patrones || bio.huellas) extras.push(`biometría borrada (${bio.patrones} patrón/es, ${bio.huellas} huella/s)`);
      await registro(req, 'ELIMINACION', `Eliminó a la clienta ${cliente.nombre} (DNI ${cliente.documento || 'S/D'})${extras.length ? ' · ' + extras.join(', ') : ''}`,
        cliente.id, { membresias_canceladas: membresiasCanceladas, patrones_borrados: bio.patrones, huellas_borradas: bio.huellas });
      res.json({ success: true, membresiasCanceladas: membresiasCanceladas.length });
    } catch (error) {
      next(error);
    }
  }

  // Derecho de cancelación (Ley 29733): la clienta lo pide en recepción y se borran sus datos al momento. La bitácora
  // guarda solo el número interno (no su nombre ni su DNI: justamente se están borrando).
  async borrarDatosAPedido(req, res, next) {
    try {
      const r = await require('../../services/perfilClientaService').borrarAPedido(req.params.id, req.body || {});
      await registro(req, 'ELIMINACION', `Borró los datos personales de la clienta #${r.id} a su pedido (derecho de cancelación, Ley 29733)`, r.id, {});
      res.json(r);
    } catch (error) {
      next(error);
    }
  }

  // ---------- Biometría ----------
  async agregarPatrones(req, res, next) {
    try {
      const { cliente, cantidad } = await biometria.agregarPatrones(req.params.id, req.body.patrones);
      await registro(req, 'MODIFICACION', `Registró ${cantidad} patrones faciales de ${cliente.nombre}`, cliente.id);
      res.json({ success: true });
    } catch (e) {
      next(e); // ErrorPatrones y AppError traen su código
    }
  }

  async borrarPatrones(req, res, next) {
    try {
      const borrados = await biometria.borrarPatrones(req.params.id);
      if (borrados) await registro(req, 'ELIMINACION', `Borró ${borrados} patrón/es facial/es de la clienta #${req.params.id}`, req.params.id);
      res.json({ success: true });
    } catch (e) {
      next(e);
    }
  }

  async borrarHuellas(req, res, next) {
    try {
      const borradas = await biometria.borrarHuellas(req.params.id);
      if (borradas) await registro(req, 'ELIMINACION', `Borró ${borradas} huella/s de la clienta #${req.params.id}`, req.params.id);
      res.json({ success: true });
    } catch (e) {
      next(e);
    }
  }

  // ---------- Huella (lector del equipo, WebAuthn) ----------
  // 1) opciones: el navegador se las pasa al lector;  2) agregarHuella: el lector respondió, se verifica y se guarda
  async opcionesHuella(req, res, next) {
    try {
      const cliente = await consentimiento.exigirVigente(req.params.id); // sin autorización vigente: 403
      if (await huella.huellaDelOtroLado({ clienteDni: cliente.documento })) throw new AppError('Ya tiene su huella registrada como personal del gimnasio: con esa misma huella marca su ingreso, no hace falta otra.', 409);
      const opciones = await huella.opcionesRegistro(huellaWeb.rpID(req), { nombre: cliente.nombre, documento: cliente.documento });
      req.session.webauthnRegistro = { challenge: opciones.challenge, cliente_id: Number(req.params.id) };
      res.json(opciones);
    } catch (e) {
      next(e);
    }
  }

  async agregarHuella(req, res, next) {
    try {
      const cliente = await consentimiento.exigirVigente(req.params.id);
      const pedido = req.session.webauthnRegistro;
      req.session.webauthnRegistro = undefined; // un solo uso
      if (!pedido || pedido.cliente_id !== Number(req.params.id)) throw new AppError('Primero pide la huella al lector.');
      const cred = await huella.verificarRegistro({ respuesta: req.body, challenge: pedido.challenge, origin: huellaWeb.origin(req), rpID: huellaWeb.rpID(req) });
      await huella.guardar(cliente.id, cred);
      await registro(req, 'MODIFICACION', `Registró una huella de ${cliente.nombre}`, req.params.id);
      res.json({ success: true });
    } catch (e) {
      next(e);
    }
  }

  // ---------- Verificación del correo (recepción) ----------
  // POST /api/clientes/:id/correo/codigo -> envía el código al correo registrado de la clienta
  async enviarCodigoCorreo(req, res, next) {
    try {
      res.json(await clienteService.enviarCodigoCorreo(req.params.id, req.ip));
    } catch (e) { next(e); }
  }

  // POST /api/clientes/:id/correo/verificar { codigo }
  async verificarCorreo(req, res, next) {
    try {
      const c = await clienteService.verificarCorreo(req.params.id, (req.body || {}).codigo);
      await registro(req, 'MODIFICACION', `Verificó el correo de ${c.nombre} (${c.correo})`, c.id);
      res.json({ success: true });
    } catch (e) { next(e); }
  }

  // ---------- Consentimiento biométrico ----------
  textoConsentimiento(req, res) {
    res.json({ version: consentimiento.VERSION, mayoria_edad: consentimiento.MAYORIA_EDAD, parentescos: consentimiento.PARENTESCOS, texto: consentimiento.TEXTO, texto_menor: consentimiento.TEXTO_MENOR });
  }

  // GET /api/clientes/:id/rutina: su rutina activa por días (null si no tiene)
  // Ficha lateral de Clientes: membresía actual, últimas asistencias y desde cuándo es socia
  async ficha(req, res, next) {
    try {
      res.json(await clienteService.ficha(req.params.id));
    } catch (error) {
      next(error);
    }
  }
  // GET /api/clientes/:id/historial: todas sus membresías y pagos (ficha lateral)
  async historial(req, res, next) {
    try {
      res.json(await clienteService.historial(req.params.id));
    } catch (error) {
      next(error);
    }
  }
  // GET /api/clientes/:id/foto: foto de perfil que la clienta subió en su app
  async fotoPerfil(req, res, next) {
    try {
      const foto = await require('../../services/perfilClientaService').foto(Number(req.params.id));
      if (!foto) return res.status(404).json({ error: 'No tiene foto de perfil.' });
      res.set({ 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' }).type('image/jpeg').send(foto);
    } catch (error) {
      next(error);
    }
  }

  async rutina(req, res, next) {
    try {
      const r = await require('../../repositories/asignacionRutinaRepository').activaDe(Number(req.params.id));
      if (!r) return res.json(null);
      const NOMBRES_DIA = { 1: 'Lunes', 2: 'Martes', 3: 'Miércoles', 4: 'Jueves', 5: 'Viernes', 6: 'Sábado', 7: 'Domingo' };
      let dias = null;
      try {
        const lista = JSON.parse(r.ejercicios || '');
        if (Array.isArray(lista)) {
          dias = lista.slice().sort((a, b) => a.diaSemana - b.diaSemana)
            .map(d => ({ dia: NOMBRES_DIA[d.diaSemana] || `Día ${d.diaSemana}`, musculos: (d.musculos || []).map(m => ({ nombre: m.nombre, ejercicios: m.ejercicios || [] })) }));
        }
      } catch (e) { /* rutina antigua en texto libre */ }
      res.json({ nombre: r.nombre, dias_semana: r.dias_semana, grupos_musculares: r.grupos_musculares, observaciones: r.observaciones, desde: r.desde, dias, texto: dias ? null : (r.ejercicios || '') });
    } catch (e) { next(e); }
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
      res.json({ success: true, edad: r.edad, es_menor: r.esMenor });
    } catch (e) { next(e); }
  }

  // PUT /api/clientes/:id/apoderado { apoderado_nombre, apoderado_documento, apoderado_parentesco, apoderado_correo, apoderado_telefono, aviso_ingreso_apoderado }
  async actualizarApoderado(req, res, next) {
    try {
      const r = await require('../../services/apoderadoService').actualizar(req.params.id, req.body || {});
      const a = r.apoderado;
      await bitacoraService.desdeReq(req, 'MODIFICACION',
        `Actualizó el apoderado de ${r.cliente.nombre}: su ${a.parentesco.toLowerCase()} ${a.nombre} (DNI ${a.documento})${a.correo ? ', ' + a.correo : ''}. Aviso con foto al ingresar: ${a.aviso ? 'autorizado' : 'no'}`,
        { modulo: 'clientes', entidad: 'clientes', entidad_id: r.cliente.id, detalle: { aviso_ingreso: a.aviso } });
      res.json({ success: true });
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
