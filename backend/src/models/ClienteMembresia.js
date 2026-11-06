const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const ClienteMembresia = sequelize.define('ClienteMembresia', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  cliente_id: { type: DataTypes.INTEGER, allowNull: false },
  catalogo_id: { type: DataTypes.INTEGER, allowNull: true }, // membresía del catálogo (tabla membresias)
  tipo: { type: DataTypes.STRING(150), allowNull: false },
  precio: { type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 0.00 },
  fecha_inicio: { type: DataTypes.DATEONLY, allowNull: false },
  fecha_vencimiento: { type: DataTypes.DATEONLY, allowNull: false },
  estado: { type: DataTypes.ENUM('Activa', 'Vencida', 'Cancelada'), allowNull: false, defaultValue: 'Activa' },
  observaciones: { type: DataTypes.TEXT },
  duplicada_de: { type: DataTypes.INTEGER, allowNull: true }, // repetida de otra membresía: se oculta (borrado lógico)
  fecha_registro: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }
}, { tableName: 'clientes_membresias', timestamps: false });

module.exports = ClienteMembresia;
