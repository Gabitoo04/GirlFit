const { sequelize, Cliente, ClienteMembresia, Pago, Membresia } = require('../models');
const emailService = require('./emailService');
const { Op } = require('sequelize');

const galeria = require('./facial/galeria');
const { validarPatrones } = require('./facial/patrones');
const { aBinario } = require('./facial/descriptor');

const { METODOS_PAGO, fechaLocal, sumarDias, precioVigente } = require('../utils/constantes');
const { AppError } = require('../utils/errores');
const pagoPartes = require('../utils/pagoPartes');
const consentimiento = require('./consentimientoService');
const { datosClienta } = require('../utils/validar');
const legal = require('./legalService');

// Versión de los términos que acepta la clienta al inscribirse (web: checkbox; recepción: se le entregan por correo)
// medio: cómo aceptó (código al correo, hoja firmada o web): constancia del contrato
const terminosAceptados = (medio) => ({ terminos_version: legal.VERSION, terminos_aceptados_en: new Date(), terminos_medio: medio });

class InscripcionService {
  // canal 'En línea' = ya cobrado por la pasarela (pagoOnlineService)
  async procesarInscripcionCompleta(data, usuarioId = null, { canal = 'Presencial', ip = null } = {}) {
    // DNI, nombre, celular, correo y dirección validados y limpios (vacíos -> NULL por los índices UNIQUE)
    Object.assign(data, datosClienta(data));
    // DNI ya consultado en RENIEC: manda el nombre (y la fecha de nacimiento, si vino) oficial, no lo que se escribió
    const oficial = await require('./consultaDniService').datosOficiales(data.documento);
    if (oficial) {
      data.nombre = oficial.nombre_completo;
      data.nombres = oficial.nombres;
      data.apellidos = [oficial.apellido_paterno, oficial.apellido_materno].filter(Boolean).join(' ');
      if (oficial.fecha_nacimiento) data.fecha_nacimiento = oficial.fecha_nacimiento;
    }
    const nombreVerificado = !!oficial;
    if (!METODOS_PAGO.includes(data.metodo_pago) && data.metodo_pago !== 'Mixto') throw new AppError('Selecciona un método de pago válido.');
    if (data.metodo_pago === 'Mixto' && canal !== 'Presencial') throw new AppError('El pago en partes es solo para cobros en recepción.');

    // Patrones faciales: validar ANTES de abrir la transacción (incluye "rostro ya registrado a otra clienta")
    let modeloFacial = null;
    const hayPatrones = Array.isArray(data.patrones_faciales) && data.patrones_faciales.length > 0;
    // Rostro o huella = datos sensibles: exigen consentimiento (y del apoderado si es menor)
    const consentido = (hayPatrones || data.huella_capturada) ? consentimiento.validarDatos(data, data.documento) : null;
    // Contrato: en recepción la clienta (o su apoderado) acepta con el código que le llegó al correo junto con los
    // términos, o firmando la hoja impresa (aceptacionTerminosService); en la web lo marca ella con su correo verificado.
    // La fecha de nacimiento es obligatoria: una menor se inscribe con su padre, madre o tutor (y nunca en línea).
    if (canal !== 'En línea' && !data.codigo_terminos && data.acepta_terminos !== true && data.acepta_terminos !== 'true') {
      throw new AppError('Falta la aceptación de los términos: envía el código al correo o marca que firmó la hoja impresa.');
    }
    const edad = consentimiento.validarEdadYApoderado(data, data.documento);
    if (edad.esMenor && canal === 'En línea') throw new AppError('Las menores de edad se inscriben en la sede, con su madre, padre o tutor.');
    const nacimiento = edad.fecha_nacimiento;
    const apoderado = {
      apoderado_nombre: edad.apoderado.nombre, apoderado_documento: edad.apoderado.documento, apoderado_parentesco: edad.apoderado.parentesco,
      apoderado_correo: edad.apoderado.correo, apoderado_telefono: edad.apoderado.telefono, aviso_ingreso_apoderado: edad.apoderado.aviso
    };
    if (hayPatrones) {
      const existente = await Cliente.findOne({ where: { documento: data.documento } });
      ({ modelo: modeloFacial } = await validarPatrones(data.patrones_faciales, existente ? existente.id : null));
    }

    // Al final de las validaciones (el código se consume al verificarlo)
    const aceptacion = canal === 'En línea'
      ? { medio: 'Página web (correo verificado)', correo: data.correo }
      : await require('./aceptacionTerminosService').exigir({ ...data, apoderado_correo: apoderado.apoderado_correo });

    // "Trae a tu amiga": el código (si lo trae) debe existir y ser para alguien que se inscribe por primera vez
    const referidos = require('./referidosService');
    const amiga = await referidos.validarParaInscripcion(data.codigo_amiga, data.documento);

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
            nombres: data.nombres,
            apellidos: data.apellidos,
            nombre_verificado: nombreVerificado,
            telefono: data.telefono,
            correo: data.correo,
            direccion: data.direccion,
            fecha_nacimiento: nacimiento,
            estado: 'Activo',
            consentimiento_biometrico: false, // el consentimiento anterior no se hereda
            ...apoderado,
            ...terminosAceptados(aceptacion.medio)
          }, { transaction: t });
          await sequelize.query('DELETE FROM patrones_faciales WHERE cliente_id = ?', { replacements: [clienteExistente.id], transaction: t });
          await sequelize.query('DELETE FROM credenciales_huella_clientes WHERE cliente_id = ?', { replacements: [clienteExistente.id], transaction: t });
          // Vuelve: las sesiones de Mi cuenta de antes no valen (ingresa de nuevo con DNI y contraseña)
          await sequelize.query('UPDATE clientes SET sesion_desde = NOW(3) WHERE id = ?', { replacements: [clienteExistente.id], transaction: t });
          await sequelize.query('DELETE FROM mi_cuenta_dispositivos WHERE documento = ?', { replacements: [clienteExistente.documento], transaction: t });
          await sequelize.query('DELETE FROM mi_cuenta_claves WHERE documento = ?', { replacements: [clienteExistente.documento], transaction: t });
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
          nombres: data.nombres,
          apellidos: data.apellidos,
          nombre_verificado: nombreVerificado,
          telefono: data.telefono,
          correo: data.correo,
          direccion: data.direccion,
          fecha_nacimiento: nacimiento,
          estado: 'Activo',
          ...apoderado,
          ...terminosAceptados(aceptacion.medio)
        }, { transaction: t });
      }

      // El precio sale del catálogo, no del formulario
      const plan = await Membresia.findOne({ where: { nombre: data.membresia_tipo, estado: 'Activo' }, transaction: t });
      if (!plan) throw new AppError('La membresía seleccionada no existe o está inactivo.');
      const dias = plan.duracion_dias;
      data.monto_pago = precioVigente(plan); // con la oferta vigente, si la hay
      // Vino con un pase de invitada: su descuento para inscribirse (48 horas tras el correo)
      const conPase = await require('./pasesService').precioConOferta(data.monto_pago, data.documento);
      data.monto_pago = conPase.precio;
      // Pago en partes: las partes deben sumar justo el precio
      const cobro = await pagoPartes.metodoYPartes(data.metodo_pago, data.partes, data.monto_pago, { canal, operacion: data.operacion });

      // Misma regla que la renovación (renovacionService): vencimiento = inicio + duración.
      // Clienta reinscrita (estaba eliminada) con una membresía aún vigente: la nueva empieza cuando
      // termina la anterior, en vez de correr en paralelo (no se superponen ni se pierden días pagados).
      const vigente = await ClienteMembresia.findOne({
        where: { cliente_id: nuevoCliente.id, estado: 'Activa', fecha_vencimiento: { [Op.gte]: fechaLocal() } },
        order: [['fecha_vencimiento', 'DESC']],
        transaction: t
      });
      const fechaInicio = vigente ? sumarDias(vigente.fecha_vencimiento, 1) : fechaLocal();
      // Días a favor (ganados por traer amigas cuando no tenía membresía): se suman a esta
      const regalo = await referidos.usarDiasAFavor(nuevoCliente.id, t);
      const fechaFin = sumarDias(fechaInicio, dias + regalo);

      const nuevaMembresia = await ClienteMembresia.create({
        cliente_id: nuevoCliente.id,
        catalogo_id: plan.id,
        tipo: plan.nombre,
        precio: data.monto_pago,
        fecha_inicio: fechaInicio,
        fecha_vencimiento: fechaFin,
        estado: 'Activa',
        observaciones: [vigente ? `Reinscripción (continúa tras la vigente hasta ${vigente.fecha_vencimiento})` : null,
          regalo ? `+${regalo} días a favor por "Trae a tu amiga"` : null,
          conPase.oferta ? `Descuento de invitada: S/ ${conPase.oferta.descuento.toFixed(2)}` : null].filter(Boolean).join(' | ') || null
      }, { transaction: t });

      const nuevoPago = await Pago.create({
        cliente_id: nuevoCliente.id,
        membresia_id: nuevaMembresia.id,
        concepto: "Inscripcion - " + data.membresia_tipo,
        monto: data.monto_pago,
        metodo_pago: data.metodo_pago,
        canal,
        estado: 'Pagado',
        operacion: cobro.operacion,
        registrado_por: usuarioId
      }, { transaction: t });
      
      await nuevoPago.update({ comprobante: require('./configWebService').numeroNotaVenta(nuevoPago.id) }, { transaction: t });
      await pagoPartes.guardarPartes((sql, params) => sequelize.query(sql, { replacements: params, transaction: t }), nuevoPago.id, cobro.partes);

      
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
             'INSERT INTO patrones_faciales (cliente_id, modelo, descriptor) VALUES (?, ?, ?)',
             {
               replacements: [nuevoCliente.id, modeloFacial, aBinario(descriptor)],
               transaction: t
             }
           );
        }
      }
      // -----------------------------------
      
      // Huella leída con el lector del equipo (inscripcionController la toma de la sesión; nunca del navegador)
      if (data.huella) {
        await sequelize.query(
          'INSERT INTO credenciales_huella_clientes (cliente_id, credential_id, public_key, counter, transports) VALUES (?, ?, ?, ?, ?)',
          { replacements: [nuevoCliente.id, data.huella.credential_id, data.huella.public_key, data.huella.counter, data.huella.transports], transaction: t });
      }
      await t.commit();
      galeria.invalidar(nuevoCliente.id); // La nueva clienta ya puede ser reconocida en la asistencia en vivo
      if (conPase.oferta) await require('./pasesService').marcarInscrita(conPase.oferta.id, nuevoCliente.id, nuevoPago.id).catch(() => {});
      // La invitó una amiga: las dos ganan sus días (la inscripción ya está pagada)
      if (amiga) await referidos.registrar({ referidoraId: amiga.id, referidaId: nuevoCliente.id, pagoId: nuevoPago.id, membresiaId: nuevaMembresia.id })
        .catch(e => console.error('Trae a tu amiga:', e.message));
      // Dictó el código que llegó a SU correo: queda verificado
      if (aceptacion.correo && aceptacion.correo === nuevoCliente.correo) await require('./verificacionCorreoService').marcarCliente(nuevoCliente.id, nuevoCliente.correo);

      
      // Enviar correo y PDFs en background
      (async () => {
        try {
          const pdfService = require('./pdfService');
          const pdfTerminos = await pdfService.generarTerminosYCondiciones(nuevoCliente.nombre);
          const pdfResponsabilidad = await pdfService.generarDeclaracionResponsabilidad(nuevoCliente.nombre, nuevoCliente.documento || 'S/D', consentido);
          // Menor sin correo propio: la bienvenida (con los PDF) le llega a su apoderado
          await emailService.enviarBienvenida(nuevoCliente.nombre, nuevoCliente.correo || apoderado.apoderado_correo, data.membresia_tipo, parseFloat(data.monto_pago), pdfTerminos, pdfResponsabilidad,
            nuevoCliente.correo ? null : apoderado.apoderado_nombre);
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

