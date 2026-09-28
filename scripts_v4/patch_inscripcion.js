const fs = require('fs');
let c = fs.readFileSync('backend/src/services/inscripcionService.js', 'utf8');

const regex = /await Pago\.create\(\{\s*cliente_id: nuevoCliente\.id,\s*membresia_id: nuevaMembresia\.id,\s*concepto: "Inscripcion - " \+ data\.membresia_tipo,\s*monto: data\.monto_pago,\s*metodo_pago: data\.metodo_pago,\s*estado: 'Pagado'\s*\}, \{ transaction: t \}\);/g;

const replacement = `const nuevoPago = await Pago.create({
        cliente_id: nuevoCliente.id,
        membresia_id: nuevaMembresia.id,
        concepto: "Inscripcion - " + data.membresia_tipo,
        monto: data.monto_pago,
        metodo_pago: data.metodo_pago,
        estado: 'Pagado'
      }, { transaction: t });
      
      await nuevoPago.update({ comprobante: 'NV-' + String(nuevoPago.id).padStart(6, '0') }, { transaction: t });`;

if(regex.test(c)){
  c = c.replace(regex, replacement);
  fs.writeFileSync('backend/src/services/inscripcionService.js', c, 'utf8');
  console.log("inscripcionService parchado con exito");
} else {
  console.log("No se encontro el patron en inscripcionService");
}
