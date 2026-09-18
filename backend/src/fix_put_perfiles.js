const fs = require('fs');

let serverJs = fs.readFileSync('backend/server.js', 'utf8');

serverJs = serverJs.replace(
  /'UPDATE perfiles SET nombre=\?, permisos=\?, estado=\? WHERE id=\?',[\r\n\s]*\[nombre, permisos, estado, id\]/,
  `'UPDATE perfiles SET nombre=?, permisos=?, estado=?, modulos=? WHERE id=?',
        [nombre, permisos, estado, modulos || null, id]`
);

fs.writeFileSync('backend/server.js', serverJs, 'utf8');
console.log('Backend actualizado para guardar los modulos.');

