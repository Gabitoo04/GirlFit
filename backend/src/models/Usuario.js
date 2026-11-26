const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Usuario = sequelize.define('Usuario', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  nombre: { type: DataTypes.STRING(100), allowNull: false },
  dni: { type: DataTypes.STRING(20), allowNull: true },
  celular: { type: DataTypes.STRING(20), allowNull: true },
  // Para decir "Entrenador" o "Entrenadora" según la persona (hay personal hombre)
  genero: { type: DataTypes.ENUM('Femenino', 'Masculino'), defaultValue: 'Femenino' },
  correo: { type: DataTypes.STRING(150), allowNull: false, unique: true },
  password_hash: { type: DataTypes.STRING(255), allowNull: false },
  // Nombre de un registro de "perfiles" (los crea el Admin desde el frontend)
  perfil: { type: DataTypes.STRING(100), defaultValue: 'Recepcionista' },
  estado: { type: DataTypes.ENUM('Activo', 'Inactivo', 'Eliminado'), defaultValue: 'Activo' },
  fecha_registro: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
  intentos_fallidos: { type: DataTypes.INTEGER, defaultValue: 0 },
  bloqueado_hasta: { type: DataTypes.DATE, allowNull: true },
  // Contrato en planta 100%: entrena gratis (fuera de su turno). huella_autorizada_en: autorizó usar su huella
  contrato_planta: { type: DataTypes.BOOLEAN, defaultValue: false },
  huella_autorizada_en: { type: DataTypes.DATE, allowNull: true }
}, { tableName: 'usuarios', timestamps: false });

module.exports = Usuario;