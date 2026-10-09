const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

// Refleja la tabla real "asistencias" (el método de ingreso va dentro de observaciones)
const Asistencia = sequelize.define('Asistencia', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  cliente_id: { type: DataTypes.INTEGER, allowNull: false },
  fecha_hora: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
  estado: { type: DataTypes.ENUM('Ingreso Exitoso', 'Denegado por Membresia'), defaultValue: 'Ingreso Exitoso' },
  observaciones: { type: DataTypes.STRING(255) }
}, { tableName: 'asistencias', timestamps: false });

module.exports = Asistencia;
