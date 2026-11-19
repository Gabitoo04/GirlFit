const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Producto = sequelize.define('Producto', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  nombre: { type: DataTypes.STRING(150), allowNull: false },
  presentacion: { type: DataTypes.STRING(150) },
  // Texto: las de siempre (Suplementos, Ropa Deportiva...) o una propia escrita en el panel (Toallas, Shakers...)
  categoria: { type: DataTypes.STRING(40), allowNull: false, defaultValue: 'Suplementos' },
  precio: { type: DataTypes.DECIMAL(10, 2), defaultValue: 0.00 },
  precio_oferta: { type: DataTypes.DECIMAL(10, 2), allowNull: true },
  // Fecha y hora de fin de la oferta; se entrega como 'AAAA-MM-DD HH:MM' (hora de Perú)
  oferta_hasta: { type: DataTypes.DATE, allowNull: true, get() { return require('../utils/constantes').fechaHoraLocal(this.getDataValue('oferta_hasta')); } },
  descuento_socias: { type: DataTypes.INTEGER, defaultValue: 0 }, // % para socias con membresía vigente (0 a 15)
  stock: { type: DataTypes.INTEGER, defaultValue: 0 },
  stock_minimo: { type: DataTypes.INTEGER, defaultValue: 5 }, // a partir de aquí se avisa (stockService)
  alerta_stock_en: { type: DataTypes.DATE },
  estado: { type: DataTypes.ENUM('Activo', 'Inactivo', 'Eliminado'), defaultValue: 'Activo' },
  imagen: { type: DataTypes.TEXT, allowNull: true },
  imagenes: { type: DataTypes.JSON, allowNull: true },
  descripcion: { type: DataTypes.TEXT, allowNull: true },
  precios_presentacion: { type: DataTypes.JSON, allowNull: true }
}, { tableName: 'productos', timestamps: false });

module.exports = Producto;