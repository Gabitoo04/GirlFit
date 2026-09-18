const fs = require('fs');

// 1. FRONTEND: usuarios.js
let frontJs = fs.readFileSync('frontend/js/usuarios.js', 'utf8');

const validationFront = `  const nombreRegex = /^[a-zA-ZáéíóúÁÉÍÓÚñÑ\\s]+$/;
  if (!nombreRegex.test(data.nombre)) {
    showToast('El nombre solo puede contener letras y espacios', 'error');
    return;
  }
`;

frontJs = frontJs.replace('const pwd = document.getElementById(\'password\').value;', validationFront + '\n  const pwd = document.getElementById(\'password\').value;');
fs.writeFileSync('frontend/js/usuarios.js', frontJs, 'utf8');

// 2. BACKEND: server.js
let serverJs = fs.readFileSync('backend/server.js', 'utf8');

const validationBack = `
    const nombreRegex = /^[a-zA-ZáéíóúÁÉÍÓÚñÑ\\s]+$/;
    if (!nombreRegex.test(nombre)) {
      return res.status(400).json({ error: 'El nombre solo puede contener letras y espacios' });
    }
`;

// Insert in POST /api/usuarios
serverJs = serverJs.replace('const { nombre, correo, password, perfil, estado } = req.body;\r\n      \r\n      // Verificar si existe', 'const { nombre, correo, password, perfil, estado } = req.body;' + validationBack + '\r\n      \r\n      // Verificar si existe');
serverJs = serverJs.replace('const { nombre, correo, password, perfil, estado } = req.body;\n      \n      // Verificar si existe', 'const { nombre, correo, password, perfil, estado } = req.body;' + validationBack + '\n      \n      // Verificar si existe');

// Insert in PUT /api/usuarios/:id
serverJs = serverJs.replace('const { nombre, correo, perfil, estado, password } = req.body;\r\n\r\n    // Obtener datos antiguos', 'const { nombre, correo, perfil, estado, password } = req.body;' + validationBack + '\r\n\r\n    // Obtener datos antiguos');
serverJs = serverJs.replace('const { nombre, correo, perfil, estado, password } = req.body;\n\n    // Obtener datos antiguos', 'const { nombre, correo, perfil, estado, password } = req.body;' + validationBack + '\n\n    // Obtener datos antiguos');

fs.writeFileSync('backend/server.js', serverJs, 'utf8');
console.log('Restricción de letras aplicada en frontend y backend.');

