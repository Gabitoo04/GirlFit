const fs = require('fs');

let html = fs.readFileSync('frontend/views/login.html', 'utf8');

// Eliminar el botón biométrico
html = html.replace(/\s*<button type="button" onclick="loginBiometrico\(\)".*?<\/button>/s, '');

fs.writeFileSync('frontend/views/login.html', html, 'utf8');

console.log('Botón biométrico eliminado del login.');
