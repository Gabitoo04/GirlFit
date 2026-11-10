const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Pago = sequelize.define('Pago', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  cliente_id: { type: DataTypes.INTEGER, allowNull: false },
  membresia_id: { type: DataTypes.INTEGER },
  concepto: { type: DataTypes.STRING(200), allowNull: false },
  monto: { type: DataTypes.DECIMAL(10, 2), defaultValue: 0.00 },
  metodo_pago: { type: DataTypes.ENUM('Efectivo', 'Yape', 'Plin', 'Transferencia', 'Tarjeta', 'Mixto'), defaultValue: 'Efectivo' }, // Mixto: en partes (pagos_partes)
  canal: { type: DataTypes.ENUM('Presencial', 'En línea'), defaultValue: 'Presencial' }, // En línea = cobrado por la pasarela
  estado: { type: DataTypes.ENUM('Pagado', 'Pendiente', 'Cancelado'), defaultValue: 'Pagado' },
  comprobante: { type: DataTypes.STRING(100) },
  operacion: { type: DataTypes.STRING(40) }, // número de operación de Yape, Plin o transferencia (utils/operacion.js)
  fecha_pago: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
  registrado_por: { type: DataTypes.INTEGER }, // usuario del staff que cobró (auditoría)
  // Los pagos no se borran: se anulan (estado 'Cancelado') dejando constancia
  anulado_motivo: { type: DataTypes.STRING(255) },
  anulado_por: { type: DataTypes.INTEGER },
  anulado_en: { type: DataTypes.DATE }
}, { tableName: 'pagos', timestamps: false });

module.exports = Pago;