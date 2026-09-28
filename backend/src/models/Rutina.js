const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Rutina = sequelize.define('Rutina', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  nombre: { type: DataTypes.STRING(150), allowNull: false },
  dias_semana: { type: DataTypes.STRING(200) },
  grupos_musculares: { type: DataTypes.STRING(300) },
  ejercicios: { type: DataTypes.TEXT },
  estado: { type: DataTypes.ENUM('Activa', 'Inactiva', 'Eliminada'), defaultValue: 'Activa' }
}, {
  tableName: 'rutinas',
  timestamps: false
});

module.exports = Rutina;
