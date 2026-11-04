// Asistencia con huella (WebAuthn): el desafío de un solo uso se guarda en la sesión
// La huella puede ser de una clienta, de alguien del personal o de alguien que es las dos cosas (mismo DNI):
//   - solo clienta: responde { cliente_id } y el panel marca su ingreso como siempre.
//   - personal: responde { personal, opciones } y recepción elige (Iniciar turno / Terminar turno / Entrenar).
//     A quién reconoció queda en la sesión 2 minutos: la acción NUNCA toma el id que mande el navegador.
const huella = require('../../services/huellaService');
const personal = require('../../services/asistenciaPersonalService');
const { AppError } = require('../../utils/errores');

// El dominio se toma de la petición: funciona en localhost, por IP o por túnel
const rpID = (req) => req.hostname;
const origin = (req) => `${req.protocol}://${req.get('host')}`;
const VIGENCIA_MS = 2 * 60 * 1000;

// Qué puede hacer: en turno solo terminarlo (no se entrena en horario de trabajo); si no, iniciar turno y, si
// tiene contrato en planta o es socia, entrenar
function opcionesDe(p, clienteId) {
  if (p.en_turno) return ['terminar'];
  return p.planta || clienteId ? ['trabajar', 'entrenar'] : ['trabajar'];
}

module.exports = {
  rpID, origin, // también los usan el registro de huellas en Clientes, Inscripción y Usuarios

  async opcionesLogin(req, res, next) {
    try {
      const opciones = await huella.opcionesLogin(rpID(req));
      req.session.webauthnLogin = opciones.challenge;
      res.json(opciones);
    } catch (e) { next(e); }
  },

  async verificarLogin(req, res, next) {
    try {
      const challenge = req.session.webauthnLogin;
      req.session.webauthnLogin = undefined; // un solo uso
      const r = await huella.verificarLogin({ respuesta: req.body, challenge, origin: origin(req), rpID: rpID(req) });
      const p = r.usuario_id ? await personal.situacion(r.usuario_id) : null;
      if (!p) return res.json({ success: true, cliente_id: r.cliente_id, nombre: r.nombre });
      req.session.huellaPersonal = { usuario_id: p.usuario_id, cliente_id: r.cliente_id, hasta: Date.now() + VIGENCIA_MS };
      res.json({ success: true, nombre: p.nombre, personal: { en_turno: p.en_turno, desde: p.desde, planta: p.planta, socia: !!r.cliente_id }, opciones: opcionesDe(p, r.cliente_id) });
    } catch (e) { next(e); }
  },

  // Recepción eligió qué hace la persona del personal que puso su huella
  async accionPersonal(req, res, next) {
    try {
      const quien = req.session.huellaPersonal;
      req.session.huellaPersonal = undefined; // un solo uso
      if (!quien || quien.hasta < Date.now()) throw new AppError('Vuelve a poner la huella: pasó mucho tiempo.', 400);
      const accion = req.body && req.body.accion;
      const bitacora = require('../../services/bitacoraService');
      const anotar = (accionBit, texto, id) => bitacora.desdeReq(req, accionBit, texto, { modulo: 'usuarios', entidad: 'asistencias_personal', entidad_id: id });

      if (accion === 'trabajar') {
        const t = await personal.marcar(quien.usuario_id, 'Huella');
        if (t.tipo !== 'entrada') throw new AppError(t.tipo === 'en_turno' ? `Ya está en turno desde las ${t.hora}.` : `${t.mensaje}: podrá iniciar otro turno más tarde.`, 409);
        await anotar('CREACION', `${t.nombre} inició su turno con huella a las ${t.hora}`, t.id);
        return res.json({ success: true, mensaje: `${t.nombre}: turno iniciado a las ${t.hora}` });
      }
      if (accion === 'terminar') {
        const t = await personal.terminarTurno(quien.usuario_id);
        const { nombre } = await personal.situacion(quien.usuario_id);
        await anotar('MODIFICACION', `${nombre} terminó su turno con huella (${t.desde} - ${t.hasta})`, t.id);
        return res.json({ success: true, mensaje: `${nombre}: turno terminado (${t.desde} - ${t.hasta})` });
      }
      if (accion === 'entrenar') {
        const p = await personal.situacion(quien.usuario_id);
        if (p.en_turno) throw new AppError(`Está en su turno desde las ${p.desde}: durante el turno no se entrena. Primero termina el turno.`, 409);
        if (p.planta) {
          const t = await personal.entrenar(quien.usuario_id, 'Huella');
          if (t.tipo === 'entrenamiento') await anotar('CREACION', `${t.nombre} registró su entrenamiento (personal en planta) a las ${t.hora}`, t.id);
          return res.json({ success: true, mensaje: `${t.nombre}: ${t.mensaje.charAt(0).toLowerCase()}${t.mensaje.slice(1)}` });
        }
        // Sin contrato en planta: entrena como cualquier socia (con su membresía vigente)
        if (!quien.cliente_id) throw new AppError('No tiene contrato en planta ni membresía: para entrenar debe inscribirse como clienta.', 403);
        const r = await require('../../services/asistenciaService').registrarIngreso(quien.cliente_id, 'Biométrico');
        if (r.estado === 'Aprobado') return res.json({ success: true, mensaje: `${p.nombre}: ingreso registrado como clienta`, cliente_id: quien.cliente_id });
        throw new AppError(r.notas, 403);
      }
      throw new AppError('Elige qué viene a hacer.', 400);
    } catch (e) { next(e); }
  }
};
