const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Pago = sequelize.define('Pago', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  cliente_id: { type: DataTypes.INTEGER, allowNull: false },
  membresia_id: { type: DataTypes.INTEGER },
  concepto: { type: DataTypes.STRING(200), allowNull: false },
  monto: { type: DataTypes.DECIMAL(10, 2), defaultValue: 0.00 },
  metodo_pago: { type: DataTypes.ENUM('Efectivo', 'Yape', 'Plin', 'Transferencia', 'Tarjeta'), defaultValue: 'Efectivo' },
  estado: { type: DataTypes.ENUM('Pagado', 'Pendiente', 'Cancelado'), defaultValue: 'Pagado' },
  comprobante: { type: DataTypes.STRING(100) },
  fecha_pago: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }
}, { tableName: 'pagos', timestamps: false });

module.exports = Pago;