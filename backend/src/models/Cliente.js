const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Cliente = sequelize.define('Cliente', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  documento: { type: DataTypes.STRING(20), unique: true },
  nombre: { type: DataTypes.STRING(150), allowNull: false },
  telefono: { type: DataTypes.STRING(20) },
  correo: { type: DataTypes.STRING(150), unique: true },
  direccion: { type: DataTypes.STRING(255) },
  estado: { type: DataTypes.ENUM('Activo', 'Inactivo', 'Eliminado'), defaultValue: 'Activo' },
  fecha_registro: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }
}, { tableName: 'clientes', timestamps: false });

module.exports = Cliente;