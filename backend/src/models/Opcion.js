const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Opcion = sequelize.define('Opcion', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  nombre: { type: DataTypes.STRING(150), allowNull: false },
  ruta: { type: DataTypes.STRING(255), allowNull: false },
  icono: { type: DataTypes.STRING(100) },
  estado: { type: DataTypes.ENUM('Activo', 'Inactivo'), defaultValue: 'Activo' }
}, { tableName: 'opciones', timestamps: false });

module.exports = Opcion;
