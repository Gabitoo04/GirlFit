const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Membresia = sequelize.define('Membresia', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  nombre: { type: DataTypes.STRING(100), allowNull: false },
  precio: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
  precio_oferta: { type: DataTypes.DECIMAL(10, 2), allowNull: true },
  // Fecha y hora de fin de la oferta; se entrega como 'AAAA-MM-DD HH:MM' (hora de Perú)
  oferta_hasta: { type: DataTypes.DATE, allowNull: true, get() { return require('../utils/constantes').fechaHoraLocal(this.getDataValue('oferta_hasta')); } },
  duracion_dias: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
  dias_congelamiento: { type: DataTypes.SMALLINT, allowNull: false, defaultValue: 0 }, // 0 = no se congela
  beneficios: { type: DataTypes.TEXT },
  en_web: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true }, // false = solo se vende en recepción
  recomendada: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false }, // la que la web destaca (una sola)
  estado: { type: DataTypes.ENUM('Activo', 'Inactivo', 'Eliminado'), defaultValue: 'Activo' }
}, { tableName: 'membresias', timestamps: false });

module.exports = Membresia;
