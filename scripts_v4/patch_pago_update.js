const fs = require('fs');
let c = fs.readFileSync('backend/src/repositories/PagoRepository.js', 'utf8');

const regexUpdate = /async update\(id, data\) {\s*const record = await Pago\.findByPk\(id\);\s*if \(record\) {\s*return await record\.update\(data\);\s*}\s*return null;\s*}/;

const replacementUpdate = `async update(id, data) {
    const record = await Pago.findByPk(id);
    if (record) {
      if (!data.comprobante && !record.comprobante) {
        data.comprobante = 'NV-' + String(id).padStart(6, '0');
      } else if (!data.comprobante && record.comprobante) {
        data.comprobante = record.comprobante; // Mantener el existente si viene vacio
      }
      return await record.update(data);
    }
    return null;
  }`;

if (regexUpdate.test(c)) {
  c = c.replace(regexUpdate, replacementUpdate);
  fs.writeFileSync('backend/src/repositories/PagoRepository.js', c, 'utf8');
  console.log('PagoRepository update() mejorado para notas de venta!');
} else {
  console.log('No se encontro el update en PagoRepository');
}
