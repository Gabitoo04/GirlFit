const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Plan = sequelize.define('Plan', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  nombre: { type: DataTypes.STRING(100), allowNull: false },
  precio: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
  duracion_dias: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
  beneficios: { type: DataTypes.TEXT },
  estado: { type: DataTypes.ENUM('Activo', 'Inactivo', 'Eliminado'), defaultValue: 'Activo' }
}, { tableName: 'planes', timestamps: false });

module.exports = Plan;
