const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Cliente = sequelize.define('Cliente', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  documento: { type: DataTypes.STRING(20), unique: true },
  nombre: { type: DataTypes.STRING(150), allowNull: false },
  nombres: { type: DataTypes.STRING(100) },
  apellidos: { type: DataTypes.STRING(100) },
  telefono: { type: DataTypes.STRING(20) },
  correo: { type: DataTypes.STRING(150), unique: true },
  correo_verificado: { type: DataTypes.BOOLEAN, defaultValue: false },
  nombre_verificado: { type: DataTypes.BOOLEAN, defaultValue: false }, // vino de RENIEC: no se edita a mano
  direccion: { type: DataTypes.STRING(255) },
  fecha_nacimiento: { type: DataTypes.DATEONLY },
  consentimiento_biometrico: { type: DataTypes.BOOLEAN, defaultValue: false }, // vigente (historial en consentimientos_biometricos)
  apoderado_nombre: { type: DataTypes.STRING(150) }, // menores: padre, madre o tutor que firmó la inscripción
  apoderado_documento: { type: DataTypes.STRING(12) },
  apoderado_parentesco: { type: DataTypes.STRING(20) },
  apoderado_correo: { type: DataTypes.STRING(150) }, // con él entra a "Mi cuenta" y recibe los avisos
  apoderado_telefono: { type: DataTypes.STRING(20) },
  aviso_ingreso_apoderado: { type: DataTypes.BOOLEAN, defaultValue: false }, // autorizó el correo con foto al ingresar
  terminos_version: { type: DataTypes.STRING(20) }, // versión de los términos que aceptó (legalService.VERSION)
  terminos_aceptados_en: { type: DataTypes.DATE },
  terminos_medio: { type: DataTypes.STRING(200) }, // cómo aceptó: código al correo, hoja firmada o web
  estado: { type: DataTypes.ENUM('Activo', 'Inactivo', 'Eliminado'), defaultValue: 'Activo' },
  fecha_registro: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
  // Pidió eliminar su cuenta desde Mi cuenta: desactivada (estado 'Inactivo'); a los 30 días se borran sus datos
  eliminacion_pedida_en: { type: DataTypes.DATE },
  sesion_desde: { type: DataTypes.DATE(3) } // las sesiones de Mi cuenta abiertas antes no valen (baja o reactivación)
}, { tableName: 'clientes', timestamps: false });

module.exports = Cliente;