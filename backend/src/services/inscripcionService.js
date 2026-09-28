const { sequelize, Cliente, ClienteMembresia, Pago, Membresia } = require('../models');
const emailService = require('./emailService');
const { Op } = require('sequelize');

class InscripcionService {
  async procesarInscripcionCompleta(data) {
    const t = await sequelize.transaction();
    let nuevoCliente;
    try {
      // Buscar si el cliente ya existe por documento o correo
      const clienteExistente = await Cliente.findOne({
        where: {
          [Op.or]: [
            { documento: data.documento },
            { correo: data.correo }
          ]
        },
        transaction: t
      });

      if (clienteExistente) {
        if (clienteExistente.estado === 'Eliminado') {
          // Reciclar cliente
          await clienteExistente.update({
            nombre: data.nombre,
            telefono: data.telefono,
            direccion: data.direccion,
            estado: 'Activo'
          }, { transaction: t });
          nuevoCliente = clienteExistente;
        } else {
          // Cliente ya existe y está activo
          throw new Error('El DNI o Correo ingresado ya pertenece a un cliente activo en el sistema.');
        }
      } else {
        // Crear nuevo cliente
        nuevoCliente = await Cliente.create({
          documento: data.documento,
          nombre: data.nombre,
          telefono: data.telefono,
          correo: data.correo,
          direccion: data.direccion,
          estado: 'Activo'
        }, { transaction: t });
      }

      const plan = await Membresia.findOne({ where: { nombre: data.membresia_tipo }, transaction: t });
      const dias = plan ? plan.duracion_dias : 30; // fallback to 30 days
      
      const fechaInicio = new Date();
      const fechaFin = new Date();
      fechaFin.setDate(fechaFin.getDate() + dias);

      const nuevaMembresia = await ClienteMembresia.create({
        cliente_id: nuevoCliente.id,
        tipo: data.membresia_tipo,
        precio: data.monto_pago,
        fecha_inicio: fechaInicio,
        fecha_vencimiento: fechaFin,
        estado: 'Activa'
      }, { transaction: t });

      const nuevoPago = await Pago.create({
        cliente_id: nuevoCliente.id,
        membresia_id: nuevaMembresia.id,
        concepto: "Inscripcion - " + data.membresia_tipo,
        monto: data.monto_pago,
        metodo_pago: data.metodo_pago,
        estado: 'Pagado'
      }, { transaction: t });
      
      await nuevoPago.update({ comprobante: 'NV-' + String(nuevoPago.id).padStart(6, '0') }, { transaction: t });

      
      // --- IA FACIAL: Guardar Patrones ---
      if (data.patrones_faciales && data.patrones_faciales.length > 0) {
        for (const descriptor of data.patrones_faciales) {
           await sequelize.query(
             'INSERT INTO patrones_faciales (cliente_id, descriptor_json) VALUES (?, ?)',
             {
               replacements: [nuevoCliente.id, JSON.stringify(descriptor)],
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

      
      emailService.enviarBienvenida(
        nuevoCliente.nombre, 
        nuevoCliente.correo, 
        data.membresia_tipo, 
        parseFloat(data.monto_pago)
      ).catch(e => console.error("Fallo al enviar correo en background:", e));

      return nuevoCliente;
    } catch (error) {
      await t.rollback();
      throw error;
    }
  }
}
module.exports = new InscripcionService();