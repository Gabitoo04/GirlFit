// PIN de autorización de hoy para anular notas de venta (el servidor de pruebas corre en este mismo proceso)
const { pinDe } = require('../../src/services/pinAnulacionService');
const { fechaLocal } = require('../../src/utils/constantes');
module.exports = () => pinDe(fechaLocal());
