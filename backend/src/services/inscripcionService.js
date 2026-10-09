const { sequelize, Cliente, ClienteMembresia, Pago, Membresia } = require('../models');
const emailService = require('./emailService');
const { Op } = require('sequelize');

const galeria = require('./facial/galeria');
const { validarPatrones } = require('./facial/patrones');

const { METODOS_PAGO, fechaLocal, sumarDias } = require('../utils/constantes');
const { AppError } = require('../utils/errores');
const consentimiento = require('./consentimientoService');

class InscripcionService {
  // canal 'En línea' = ya cobrado por la pasarela (pagoOnlineService)
  async procesarInscripcionCompleta(data, usuarioId = null, { canal = 'Presencial', ip = null } = {}) {
    // Campos vacíos se guardan como NULL: '' choca con el índice UNIQUE de correo/documento
    data.documento = (data.documento || '').trim() || null;
    data.correo = (data.correo || '').trim() || null;
    data.telefono = (data.telefono || '').trim() || null;
    data.direccion = (data.direccion || '').trim() || null;

    if (!data.documento) throw new AppError('El DNI es obligatorio.');
    if (!METODOS_PAGO.includes(data.metodo_pago)) throw new AppError('Selecciona un método de pago válido.');

    // Patrones faciales: validar ANTES de abrir la transacción (incluye "rostro ya registrado a otra clienta")
    let modeloFacial = null;
    const hayPatrones = Array.isArray(data.patrones_faciales) && data.patrones_faciales.length > 0;
    // Rostro o huella = datos sensibles: exigen consentimiento (y del apoderado si es menor)
    const consentido = (hayPatrones || data.huella_capturada) ? consentimiento.validarDatos(data, data.documento) : null;
    const nacimiento = /^\d{4}-\d{2}-\d{2}$/.test(String(data.fecha_nacimiento || '')) ? data.fecha_nacimiento : null;
    if (hayPatrones) {
      const existente = await Cliente.findOne({ where: { documento: data.documento } });
      ({ modelo: modeloFacial } = await validarPatrones(data.patrones_faciales, existente ? existente.id : null));
    }

    const t = await sequelize.transaction();
    let nuevoCliente;
    try {
      // Buscar si el cliente ya existe por documento o correo (solo los que vienen informados)
      const criterios = [{ documento: data.documento }];
      if (data.correo) criterios.push({ correo: data.correo });
      const clienteExistente = await Cliente.findOne({
        where: { [Op.or]: criterios },
        transaction: t
      });

      if (clienteExistente) {
        if (clienteExistente.estado === 'Eliminado') {
          // Reciclar cliente: la biometría antigua puede ser de otra persona, se descarta
          await clienteExistente.update({
            documento: data.documento,
            nombre: data.nombre,
            telefono: data.telefono,
            correo: data.correo,
            direccion: data.direccion,
            fecha_nacimiento: nacimiento,
            estado: 'Activo',
            consentimiento_biometrico: false // el consentimiento anterior no se hereda
          }, { transaction: t });
          await sequelize.query('DELETE FROM patrones_faciales WHERE cliente_id = ?', { replacements: [clienteExistente.id], transaction: t });
          await sequelize.query('DELETE FROM credenciales_huella_clientes WHERE cliente_id = ?', { replacements: [clienteExistente.id], transaction: t });
          nuevoCliente = clienteExistente;
        } else {
          // Cliente ya existe y está activo
          throw new AppError('El DNI o Correo ingresado ya pertenece a un cliente activo en el sistema.');
        }
      } else {
        // Crear nuevo cliente
        nuevoCliente = await Cliente.create({
          documento: data.documento,
          nombre: data.nombre,
          telefono: data.telefono,
          correo: data.correo,
          direccion: data.direccion,
          fecha_nacimiento: nacimiento,
          estado: 'Activo'
        }, { transaction: t });
      }

      // El precio sale del catálogo, no del formulario
      const plan = await Membresia.findOne({ where: { nombre: data.membresia_tipo, estado: 'Activo' }, transaction: t });
      if (!plan) throw new AppError('El plan de membresía seleccionado no existe o está inactivo.');
      const dias = plan.duracion_dias;
      data.monto_pago = plan.precio;

      // Misma regla que la renovación (renovacionService): vencimiento = inicio + duración.
      // Clienta reinscrita (estaba eliminada) con una membresía aún vigente: la nueva empieza cuando
      // termina la anterior, en vez de correr en paralelo (no se superponen ni se pierden días pagados).
      const vigente = await ClienteMembresia.findOne({
        where: { cliente_id: nuevoCliente.id, estado: 'Activa', fecha_vencimiento: { [Op.gte]: fechaLocal() } },
        order: [['fecha_vencimiento', 'DESC']],
        transaction: t
      });
      const fechaInicio = vigente ? sumarDias(vigente.fecha_vencimiento, 1) : fechaLocal();
      const fechaFin = sumarDias(fechaInicio, dias);

      const nuevaMembresia = await ClienteMembresia.create({
        cliente_id: nuevoCliente.id,
        tipo: data.membresia_tipo,
        precio: data.monto_pago,
        fecha_inicio: fechaInicio,
        fecha_vencimiento: fechaFin,
        estado: 'Activa',
        observaciones: vigente ? `Reinscripción (continúa tras la vigente hasta ${vigente.fecha_vencimiento})` : null
      }, { transaction: t });

      const nuevoPago = await Pago.create({
        cliente_id: nuevoCliente.id,
        membresia_id: nuevaMembresia.id,
        concepto: "Inscripcion - " + data.membresia_tipo,
        monto: data.monto_pago,
        metodo_pago: data.metodo_pago,
        canal,
        estado: 'Pagado',
        registrado_por: usuarioId
      }, { transaction: t });
      
      await nuevoPago.update({ comprobante: 'NV-' + String(nuevoPago.id).padStart(6, '0') }, { transaction: t });

      
      if (consentido) {
        await consentimiento.registrarOtorgado(nuevoCliente.id, consentido, {
          usuarioId, ip,
          ejecutar: (sql, params) => sequelize.query(sql, { replacements: params, transaction: t })
        });
      }

      // --- IA FACIAL: Guardar Patrones ---
      if (hayPatrones) {
        for (const descriptor of data.patrones_faciales) {
           await sequelize.query(
             'INSERT INTO patrones_faciales (cliente_id, modelo, descriptor_json) VALUES (?, ?, ?)',
             {
               replacements: [nuevoCliente.id, modeloFacial, JSON.stringify(descriptor)],
               transaction: t
             }
           );
        }
      }
      // -----------------------------------
      
      // --- HUELLA SIMULADA ---
      if (data.huella_capturada) {
         // Insertar un registro falso de huella para que el módulo de clientes lo reconozca
         await sequelize.query(
             'INSERT INTO credenciales_huella_clientes (cliente_id, credential_id, public_key, transports) VALUES (?, ?, ?, ?)',
             {
               replacements: [nuevoCliente.id, 'HUELLA_MANUAL_' + Date.now(), 'simulated_key_not_webauthn', 'usb'],
               transaction: t
             }
         );
      }
      // -----------------------------------
      await t.commit();
      galeria.invalidar(); // La nueva clienta ya puede ser reconocida en la asistencia en vivo

      
      // Enviar correo y PDFs en background
      (async () => {
        try {
          const pdfService = require('./pdfService');
          const pdfTerminos = await pdfService.generarTerminosYCondiciones(nuevoCliente.nombre);
          const pdfResponsabilidad = await pdfService.generarDeclaracionResponsabilidad(nuevoCliente.nombre, nuevoCliente.documento || 'S/D', consentido);
          await emailService.enviarBienvenida(nuevoCliente.nombre, nuevoCliente.correo, data.membresia_tipo, parseFloat(data.monto_pago), pdfTerminos, pdfResponsabilidad);
        } catch (e) {
          console.error("Fallo al generar PDFs o enviar correo en background:", e);
        }
      })();

      return { cliente: nuevoCliente, pago: nuevoPago, plan };
    } catch (error) {
      await t.rollback();
      throw error;
    }
  }
}
module.exports = new InscripcionService();

