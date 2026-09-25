const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const PerfilOpcion = sequelize.define('PerfilOpcion', {
  perfil_id: { type: DataTypes.INTEGER, primaryKey: true },
  opcion_id: { type: DataTypes.INTEGER, primaryKey: true }
}, { tableName: 'perfil_opciones', timestamps: false });

module.exports = PerfilOpcion;
