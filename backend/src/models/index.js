const sequelize = require('../config/database');
const Usuario = require('./Usuario');
const Cliente = require('./Cliente');
const Plan = require('./Plan');
const Producto = require('./Producto');
const Membresia = require('./Membresia');
const Pago = require('./Pago');
const Asistencia = require('./Asistencia');
const Perfil = require('./Perfil');
const Opcion = require('./Opcion');
const PerfilOpcion = require('./PerfilOpcion');
let Rutina;
try { Rutina = require('./Rutina'); } catch(e) {}

Cliente.hasMany(Membresia, { foreignKey: 'cliente_id' });
Membresia.belongsTo(Cliente, { foreignKey: 'cliente_id' });

Cliente.hasMany(Pago, { foreignKey: 'cliente_id' });
Pago.belongsTo(Cliente, { foreignKey: 'cliente_id' });

Cliente.hasMany(Asistencia, { foreignKey: 'cliente_id' });
Asistencia.belongsTo(Cliente, { foreignKey: 'cliente_id' });

Perfil.belongsToMany(Opcion, { through: PerfilOpcion, foreignKey: 'perfil_id', otherKey: 'opcion_id', as: 'opciones' });
Opcion.belongsToMany(Perfil, { through: PerfilOpcion, foreignKey: 'opcion_id', otherKey: 'perfil_id', as: 'perfiles' });

module.exports = {
  sequelize,
  Usuario,
  Cliente,
  Plan,
  Producto,
  Membresia,
  Pago,
  Asistencia,
  Perfil,
  Opcion,
  PerfilOpcion,
  Rutina
};