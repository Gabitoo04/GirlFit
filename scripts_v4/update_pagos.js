const fs = require('fs');

// 1. Update pagos.html
let html = fs.readFileSync('frontend/views/pagos.html', 'utf8');

// Header
html = html.replace('<th>Estado</th>\n            <th>Fecha</th>', '<th>Estado</th>\n            <th>Nota de Venta</th>\n            <th>Fecha</th>');
html = html.replace('<th>Estado</th>\r\n            <th>Fecha</th>', '<th>Estado</th>\n            <th>Nota de Venta</th>\n            <th>Fecha</th>');

// Colspan
html = html.replace('colspan="8"', 'colspan="9"');

// Form label
html = html.replace('N° Comprobante (opcional)', 'Nota de Venta (opcional)');
html = html.replace('Ej: RCP-001', 'Ej: NV-001');

fs.writeFileSync('frontend/views/pagos.html', html, 'utf8');

// 2. Update pagos.js
let js = fs.readFileSync('frontend/js/pagos.js', 'utf8');

// Add to table row
js = js.replace('<td><span class="badge ${estadoBadge}">${p.estado}</span></td>\n          <td>${fecha}</td>', '<td><span class="badge ${estadoBadge}">${p.estado}</span></td>\n          <td>${p.comprobante || "-"}</td>\n          <td>${fecha}</td>');
js = js.replace('<td><span class="badge ${estadoBadge}">${p.estado}</span></td>\r\n          <td>${fecha}</td>', '<td><span class="badge ${estadoBadge}">${p.estado}</span></td>\n          <td>${p.comprobante || "-"}</td>\n          <td>${fecha}</td>');

// Update labels in JS
js = js.replace('title="Imprimir Comprobante"', 'title="Imprimir Nota de Venta"');
js = js.replace('Comprobante de Pago #', 'Nota de Venta #');
js = js.replace('<p class="title">Comprobante de Pago</p>', '<p class="title">Nota de Venta</p>');

fs.writeFileSync('frontend/js/pagos.js', js, 'utf8');

console.log('Modificaciones de Nota de Venta realizadas correctamente');
