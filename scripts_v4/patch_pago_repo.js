const fs = require('fs');
let c = fs.readFileSync('backend/src/repositories/PagoRepository.js', 'utf8');

const regex = /async create\(data\)\s*{\s*return await Pago\.create\(data\);\s*}/;
const replacement = `async create(data) {
    const pago = await Pago.create(data);
    if (!pago.comprobante) {
      const nv = 'NV-' + String(pago.id).padStart(6, '0');
      await pago.update({ comprobante: nv });
    }
    return pago;
  }`;

if (regex.test(c)) {
  c = c.replace(regex, replacement);
  fs.writeFileSync('backend/src/repositories/PagoRepository.js', c, 'utf8');
  console.log('PagoRepository actualizado!');
} else {
  console.log('No se encontro el patron.');
}
