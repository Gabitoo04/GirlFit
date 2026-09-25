const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Usuario = sequelize.define('Usuario', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  nombre: { type: DataTypes.STRING(100), allowNull: false },
  correo: { type: DataTypes.STRING(150), allowNull: false, unique: true },
  password_hash: { type: DataTypes.STRING(255), allowNull: false },
  perfil: { type: DataTypes.ENUM('Admin', 'Entrenadora', 'Recepcionista'), defaultValue: 'Recepcionista' },
  estado: { type: DataTypes.ENUM('Activo', 'Inactivo', 'Eliminado'), defaultValue: 'Activo' },
  fecha_registro: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
  two_factor_secret: { type: DataTypes.STRING(255), allowNull: true },
  two_factor_enabled: { type: DataTypes.BOOLEAN, defaultValue: false }
}, { tableName: 'usuarios', timestamps: false });

module.exports = Usuario;