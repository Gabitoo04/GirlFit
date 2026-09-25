const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Asistencia = sequelize.define('Asistencia', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  cliente_id: { type: DataTypes.INTEGER, allowNull: false },
  fecha_hora: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
  metodo_ingreso: { type: DataTypes.ENUM('Manual', 'Biometrico'), defaultValue: 'Biometrico' },
  estado: { type: DataTypes.ENUM('Aprobado', 'Denegado'), defaultValue: 'Aprobado' },
  notas: { type: DataTypes.STRING(255) }
}, { tableName: 'asistencias', timestamps: false });

module.exports = Asistencia;