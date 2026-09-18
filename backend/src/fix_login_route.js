const fs = require('fs');
let code = fs.readFileSync('backend/server.js', 'utf8');
code = code.replace(/path\.join\(__dirname, 'vistas', 'login\.html'\)/g, "path.join(__dirname, '../frontend/views', 'login.html')");
fs.writeFileSync('backend/server.js', code, 'utf8');
console.log('Ruta login.html actualizada en server.js');

