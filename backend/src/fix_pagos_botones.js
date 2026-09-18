const fs = require('fs');
let js = fs.readFileSync('frontend/js/pagos.js', 'utf8');

const regex = /<td class="admin-action-col">[\s\S]*?<\/td>/;
const newButtons = `<td class="admin-action-col text-end">
              <button class="btn btn-sm btn-outline-info" title="Imprimir Comprobante" onclick="imprimirComprobante(\${p.id})"><i class="fas fa-file-invoice"></i></button>
              <button class="btn btn-sm btn-outline-primary" title="Editar" onclick="editarPago(\${p.id})"><i class="fas fa-edit"></i></button>
              <button class="btn btn-sm btn-outline-danger" title="Eliminar" onclick="eliminarPago(\${p.id})"><i class="fas fa-trash"></i></button>
            </td>`;

if (js.match(regex)) {
    js = js.replace(regex, newButtons);
    fs.writeFileSync('frontend/js/pagos.js', js, 'utf8');
    console.log('Botones de pagos actualizados con el de imprimir.');
} else {
    console.log('No se encontró regex');
}

