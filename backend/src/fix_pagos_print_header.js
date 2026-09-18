const fs = require('fs');
let js = fs.readFileSync('frontend/js/pagos.js', 'utf8');

const printStyles = `
          @media print {
            @page { margin: 0; }
            body { margin: 1cm; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          }
`;

if (!js.includes('@page { margin: 0; }')) {
    js = js.replace('</style>', printStyles + '        </style>');
    fs.writeFileSync('frontend/js/pagos.js', js, 'utf8');
    console.log('Se añadieron estilos de impresión para ocultar cabeceras y pies de página.');
} else {
    console.log('Los estilos ya existen.');
}

