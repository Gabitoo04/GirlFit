const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Membresia = sequelize.define('Membresia', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  nombre: { type: DataTypes.STRING(100), allowNull: false },
  precio: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
  precio_oferta: { type: DataTypes.DECIMAL(10, 2), allowNull: true },
  oferta_hasta: { type: DataTypes.DATEONLY, allowNull: true },
  duracion_dias: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
  dias_congelamiento: { type: DataTypes.SMALLINT, allowNull: false, defaultValue: 0 }, // 0 = no se congela
  beneficios: { type: DataTypes.TEXT },
  estado: { type: DataTypes.ENUM('Activo', 'Inactivo', 'Eliminado'), defaultValue: 'Activo' }
}, { tableName: 'membresias', timestamps: false });

module.exports = Membresia;
