const sequelize = require('../config/database');
const Usuario = require('./Usuario');
const Cliente = require('./Cliente');

const Producto = require('./Producto');
const Membresia = require('./Membresia');
const ClienteMembresia = require('./ClienteMembresia');
const Pago = require('./Pago');
const Asistencia = require('./Asistencia');
const Perfil = require('./Perfil');
const Opcion = require('./Opcion');
const PerfilOpcion = require('./PerfilOpcion');
const Rutina = require('./Rutina'); // si falla al cargar, el servidor avisa al arrancar (antes se ocultaba el error)

Cliente.hasMany(ClienteMembresia, { foreignKey: 'cliente_id' });
ClienteMembresia.belongsTo(Cliente, { foreignKey: 'cliente_id' });

Membresia.hasMany(ClienteMembresia, { foreignKey: 'catalogo_id' });
ClienteMembresia.belongsTo(Membresia, { foreignKey: 'catalogo_id' });

Cliente.hasMany(Pago, { foreignKey: 'cliente_id' });
Pago.belongsTo(Cliente, { foreignKey: 'cliente_id' });

Cliente.hasMany(Asistencia, { foreignKey: 'cliente_id' });
Asistencia.belongsTo(Cliente, { foreignKey: 'cliente_id' });

Perfil.belongsToMany(Opcion, { through: PerfilOpcion, foreignKey: 'perfil_id', otherKey: 'opcion_id', as: 'opciones' });
Opcion.belongsToMany(Perfil, { through: PerfilOpcion, foreignKey: 'opcion_id', otherKey: 'perfil_id', as: 'perfiles' });

module.exports = {
  Rutina,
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
};