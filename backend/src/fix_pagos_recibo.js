const fs = require('fs');

let js = fs.readFileSync('frontend/js/pagos.js', 'utf8');

// Modificar los botones de acción en la tabla
const oldButtons = `<td class="admin-action-col">
              <button class="btn btn-sm btn-outline-primary" onclick="editarPago(\${p.id})"><i class="fas fa-edit"></i></button>
              <button class="btn btn-sm btn-outline-danger" onclick="eliminarPago(\${p.id})"><i class="fas fa-trash"></i></button>
            </td>`;

const newButtons = `<td class="admin-action-col">
              <button class="btn btn-sm btn-outline-info" title="Imprimir Comprobante" onclick="imprimirComprobante(\${p.id})"><i class="fas fa-file-invoice"></i></button>
              <button class="btn btn-sm btn-outline-primary" title="Editar" onclick="editarPago(\${p.id})"><i class="fas fa-edit"></i></button>
              <button class="btn btn-sm btn-outline-danger" title="Eliminar" onclick="eliminarPago(\${p.id})"><i class="fas fa-trash"></i></button>
            </td>`;

js = js.replace(oldButtons, newButtons);

// Add the print function
const printFunc = `
window.imprimirComprobante = async function(id) {
  const p = (window._pagosData || []).find(x => x.id === id);
  if (!p) return;

  // Obtener config web para logo y datos si es necesario
  let logoUrl = '/img/logo.png';
  let empresa = 'GIRL FIT';
  
  const ventana = window.open('', '_blank', 'width=800,height=600');
  ventana.document.write(\`
    <html>
      <head>
        <title>Comprobante de Pago #\${p.id}</title>
        <style>
          body { font-family: 'Arial', sans-serif; padding: 20px; background: #f8f9fa; color: #333; }
          .receipt { max-width: 400px; margin: 0 auto; background: #fff; padding: 30px; border-radius: 12px; box-shadow: 0 4px 15px rgba(0,0,0,0.1); }
          .header { text-align: center; border-bottom: 2px dashed #eee; padding-bottom: 20px; margin-bottom: 20px; }
          .logo { max-width: 150px; margin-bottom: 15px; }
          .title { font-size: 20px; font-weight: bold; margin: 0; color: #ff2a7a; text-transform: uppercase; letter-spacing: 1px; }
          .subtitle { font-size: 14px; color: #777; margin-top: 5px; }
          .row { display: flex; justify-content: space-between; margin-bottom: 12px; font-size: 14px; border-bottom: 1px solid #f9f9f9; padding-bottom: 5px; }
          .row:last-child { border-bottom: none; }
          .label { font-weight: bold; color: #555; }
          .value { text-align: right; color: #111; }
          .total-row { display: flex; justify-content: space-between; margin-top: 20px; padding-top: 15px; border-top: 2px solid #ff2a7a; font-size: 18px; font-weight: bold; }
          .footer { text-align: center; margin-top: 30px; font-size: 12px; color: #888; }
          .badge { display: inline-block; padding: 3px 8px; border-radius: 4px; font-size: 12px; color: #fff; background: #6c757d; }
          .badge-success { background: #198754; }
          .badge-warning { background: #ffc107; color: #000; }
        </style>
      </head>
      <body>
        <div class="receipt">
          <div class="header">
            <img src="\${window.location.origin}\${logoUrl}" class="logo" alt="Logo" onerror="this.style.display='none'">
            <p class="title">Comprobante de Pago</p>
            <p class="subtitle">N° \${p.comprobante ? p.comprobante : 'GF-000' + p.id}</p>
          </div>
          
          <div class="row">
            <span class="label">Fecha y Hora:</span>
            <span class="value">\${new Date(p.fecha_pago).toLocaleString('es-PE')}</span>
          </div>
          <div class="row">
            <span class="label">Cliente:</span>
            <span class="value">\${p.usuario_nombre}</span>
          </div>
          <div class="row">
            <span class="label">Concepto:</span>
            <span class="value">\${p.concepto}</span>
          </div>
          <div class="row">
            <span class="label">Método:</span>
            <span class="value">\${p.metodo_pago}</span>
          </div>
          <div class="row">
            <span class="label">Estado:</span>
            <span class="value">
              <span class="badge \${p.estado === 'Pagado' ? 'badge-success' : 'badge-warning'}">\${p.estado}</span>
            </span>
          </div>
          
          <div class="total-row">
            <span>TOTAL</span>
            <span style="color: #ff2a7a;">S/. \${Number(p.monto).toFixed(2)}</span>
          </div>
          
          <div class="footer">
            <p>¡Gracias por tu preferencia!</p>
          </div>
        </div>
        <script>
          setTimeout(() => { window.print(); window.close(); }, 500);
        </script>
      </body>
    </html>
  \`);
  ventana.document.close();
};
`;

if (!js.includes('imprimirComprobante')) {
    js += '\n' + printFunc;
    fs.writeFileSync('frontend/js/pagos.js', js, 'utf8');
    console.log('Se añadió la funcionalidad de impresión a pagos.js');
}

