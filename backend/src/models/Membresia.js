const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Membresia = sequelize.define('Membresia', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  cliente_id: { type: DataTypes.INTEGER, allowNull: false },
  tipo: { type: DataTypes.STRING(150), defaultValue: 'Mensual' }, // CHANGED from ENUM to STRING
  precio: { type: DataTypes.DECIMAL(10, 2), defaultValue: 0.00 },
  fecha_inicio: { type: DataTypes.DATEONLY, allowNull: false },
  fecha_vencimiento: { type: DataTypes.DATEONLY, allowNull: false },
  estado: { type: DataTypes.ENUM('Activa', 'Vencida', 'Cancelada'), defaultValue: 'Activa' },
  observaciones: { type: DataTypes.TEXT },
  fecha_registro: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }
}, { tableName: 'membresias', timestamps: false });

module.exports = Membresia;