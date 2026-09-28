const fs = require('fs');
let html = fs.readFileSync('frontend/views/pagos.html', 'utf8');

html = html.replace('<input type="text" class="form-control" id="pago_comprobante" placeholder="Ej: NV-001">', '<input type="text" class="form-control" id="pago_comprobante" placeholder="Automático" disabled>');
html = html.replace('<label class="form-label">Nota de Venta (opcional)</label>', '<label class="form-label">Nota de Venta</label>');

fs.writeFileSync('frontend/views/pagos.html', html, 'utf8');
console.log('Pagos HTML ajustado a modo automático');
