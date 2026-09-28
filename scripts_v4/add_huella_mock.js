const fs = require('fs');

let service = fs.readFileSync('backend/src/services/inscripcionService.js', 'utf8');

const regex = /\/\/ --- IA FACIAL: Guardar Patrones ---[\s\S]*?\/\/ -----------------------------------/;

const newLogic = `// --- IA FACIAL: Guardar Patrones ---
      if (data.patrones_faciales && data.patrones_faciales.length > 0) {
        for (const descriptor of data.patrones_faciales) {
           await sequelize.query(
             'INSERT INTO patrones_faciales (cliente_id, descriptor_json) VALUES (?, ?)',
             {
               replacements: [nuevoCliente.id, JSON.stringify(descriptor)],
               transaction: t
             }
           );
        }
      }
      // -----------------------------------
      
      // --- HUELLA SIMULADA ---
      if (data.huella_capturada) {
         // Insertar un registro falso de huella para que el módulo de clientes lo reconozca
         await sequelize.query(
             'INSERT INTO credenciales_huella_clientes (cliente_id, credential_id, public_key, transports) VALUES (?, ?, ?, ?)',
             {
               replacements: [nuevoCliente.id, 'HUELLA_MANUAL_' + Date.now(), 'simulated_key_not_webauthn', 'usb'],
               transaction: t
             }
         );
      }
      // -----------------------------------`;

if (service.includes('// --- IA FACIAL: Guardar Patrones ---')) {
    service = service.replace(regex, newLogic);
    fs.writeFileSync('backend/src/services/inscripcionService.js', service, 'utf8');
    console.log('Huella mock logic added to inscripcionService.');
}
