const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

async function run() {
  const p = mysql.createPool({host:'localhost', user:'root', database:'girlfit_db'});
  
  try {
    // 1. Rename tables in DB
    console.log("Renaming DB tables...");
    await p.query('RENAME TABLE membresias TO clientes_membresias');
    await p.query('RENAME TABLE planes TO membresias');
    await p.query('DROP TABLE IF EXISTS catalogo_membresias');
    console.log("DB renamed successfully.");
  } catch (e) {
    console.error("DB Error (might be already renamed):", e.message);
  }

  // 2. Rename Model Files
  console.log("Updating models...");
  
  // We will rename Plan.js to Membresia.js and old Membresia.js to ClienteMembresia.js
  // Let's create the contents directly to be safe
  const modelMembresia = `const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Membresia = sequelize.define('Membresia', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  nombre: { type: DataTypes.STRING(100), allowNull: false },
  precio: { type: DataTypes.DECIMAL(10, 2), allowNull: false },
  duracion_dias: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
  beneficios: { type: DataTypes.TEXT },
  estado: { type: DataTypes.ENUM('Activo', 'Inactivo', 'Eliminado'), defaultValue: 'Activo' }
}, { tableName: 'membresias', timestamps: false });

module.exports = Membresia;
`;

  const modelClienteMembresia = `const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const ClienteMembresia = sequelize.define('ClienteMembresia', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  cliente_id: { type: DataTypes.INTEGER, allowNull: false },
  tipo: { type: DataTypes.STRING(150), allowNull: false },
  precio: { type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 0.00 },
  fecha_inicio: { type: DataTypes.DATEONLY, allowNull: false },
  fecha_vencimiento: { type: DataTypes.DATEONLY, allowNull: false },
  estado: { type: DataTypes.ENUM('Activa', 'Vencida', 'Cancelada'), allowNull: false, defaultValue: 'Activa' },
  observaciones: { type: DataTypes.TEXT },
  fecha_registro: { type: DataTypes.DATE, defaultValue: DataTypes.NOW }
}, { tableName: 'clientes_membresias', timestamps: false });

module.exports = ClienteMembresia;
`;

  fs.writeFileSync('backend/src/models/Membresia.js', modelMembresia, 'utf8');
  fs.writeFileSync('backend/src/models/ClienteMembresia.js', modelClienteMembresia, 'utf8');
  
  if (fs.existsSync('backend/src/models/Plan.js')) {
    fs.unlinkSync('backend/src/models/Plan.js');
  }

  // 3. Update index.js
  console.log("Updating index.js...");
  let indexJs = fs.readFileSync('backend/src/models/index.js', 'utf8');
  indexJs = indexJs.replace(/const Plan = require\('\.\/Plan'\);/g, '');
  indexJs = indexJs.replace(/const Membresia = require\('\.\/Membresia'\);/g, `const Membresia = require('./Membresia');\nconst ClienteMembresia = require('./ClienteMembresia');`);
  
  indexJs = indexJs.replace(/Cliente\.hasMany\(Membresia/g, 'Cliente.hasMany(ClienteMembresia');
  indexJs = indexJs.replace(/Membresia\.belongsTo\(Cliente/g, 'ClienteMembresia.belongsTo(Cliente');
  indexJs = indexJs.replace(/Pago\.belongsTo\(Membresia/g, 'Pago.belongsTo(ClienteMembresia');
  
  indexJs = indexJs.replace(/module\.exports = {[^}]+};/, `module.exports = {
  sequelize,
  Usuario,
  Perfil,
  PerfilOpcion,
  Opcion,
  Producto,
  ClienteMembresia,
  Membresia,
  Pago,
  Asistencia,
  Cliente
};`);
  fs.writeFileSync('backend/src/models/index.js', indexJs, 'utf8');

  // 4. Update CatalogoController.js
  console.log("Updating catalogoController.js...");
  let catCtrl = fs.readFileSync('backend/src/controllers/catalogoController.js', 'utf8');
  catCtrl = catCtrl.replace(/const { Plan }/g, 'const { Membresia }');
  catCtrl = catCtrl.replace(/Plan\.findAll/g, 'Membresia.findAll');
  catCtrl = catCtrl.replace(/Plan\.create/g, 'Membresia.create');
  catCtrl = catCtrl.replace(/Plan\.findByPk/g, 'Membresia.findByPk');
  fs.writeFileSync('backend/src/controllers/catalogoController.js', catCtrl, 'utf8');

  // 5. Update inscripcionService.js
  console.log("Updating inscripcionService.js...");
  let insSvc = fs.readFileSync('backend/src/services/inscripcionService.js', 'utf8');
  insSvc = insSvc.replace(/const { sequelize, Cliente, Membresia, Pago, Plan } = require\('\.\.\/models'\);/, 'const { sequelize, Cliente, ClienteMembresia, Pago, Membresia } = require(\'../models\');');
  insSvc = insSvc.replace(/Plan\.findOne/g, 'Membresia.findOne');
  insSvc = insSvc.replace(/Membresia\.create/g, 'ClienteMembresia.create');
  fs.writeFileSync('backend/src/services/inscripcionService.js', insSvc, 'utf8');

  // 6. Update database.sql documentation
  let dbSql = fs.readFileSync('documentacion/database.sql', 'utf8');
  dbSql = dbSql.replace(/CREATE TABLE IF NOT EXISTS planes \(/g, 'CREATE TABLE IF NOT EXISTS membresias (');
  dbSql = dbSql.replace(/CREATE TABLE IF NOT EXISTS membresias \(/g, 'CREATE TABLE IF NOT EXISTS clientes_membresias (');
  dbSql = dbSql.replace(/REFERENCES membresias\(id\)/g, 'REFERENCES clientes_membresias(id)');
  dbSql = dbSql.replace(/INSERT IGNORE INTO planes/g, 'INSERT IGNORE INTO membresias');
  dbSql = dbSql.replace(/INSERT IGNORE INTO membresias \(cliente_id/g, 'INSERT IGNORE INTO clientes_membresias (cliente_id');
  fs.writeFileSync('documentacion/database.sql', dbSql, 'utf8');
  
  // 7. Restart node via exit 0
  console.log("Done refactoring backend.");
  process.exit(0);
}
run();
