const fs = require('fs');

// 1. Modificar backend/src/services/usuarioService.js
let usJs = fs.readFileSync('backend/src/services/usuarioService.js', 'utf8');

// En crearUsuario
usJs = usJs.replace(
    /perfil: data\.perfil \|\| 'Recepcionista',/,
    "perfil: data.perfil || 'Recepcionista',\n      dni: data.dni || null,\n      celular: data.celular || null,"
);

// En actualizarUsuario
usJs = usJs.replace(
    /perfil: data\.perfil,/,
    "perfil: data.perfil,\n      dni: data.dni || null,\n      celular: data.celular || null,"
);

fs.writeFileSync('backend/src/services/usuarioService.js', usJs, 'utf8');

// 2. Modificar frontend/views/usuarios.html
let html = fs.readFileSync('frontend/views/usuarios.html', 'utf8');
if (!html.includes('<th>DNI</th>')) {
    html = html.replace(
        /<th>Perfil<\/th>\s*<th>Estado<\/th>/,
        "<th>Perfil</th>\n            <th>DNI</th>\n            <th>Teléfono</th>\n            <th>Estado</th>"
    );
    fs.writeFileSync('frontend/views/usuarios.html', html, 'utf8');
}

// 3. Modificar frontend/js/usuarios.js
let js = fs.readFileSync('frontend/js/usuarios.js', 'utf8');

// a) Actualizar editarUsuario onclick
js = js.replace(
    /onclick="editarUsuario\(\$\{item\.id\}, '\$\{item\.nombre\}', '\$\{item\.correo\}', '\$\{item\.perfil\}', '\$\{item\.estado\}'\)"/g,
    "onclick=\"editarUsuario(${item.id}, '${item.nombre}', '${item.correo}', '${item.perfil}', '${item.estado}', '${item.dni || ''}', '${item.celular || ''}')\""
);

// b) Actualizar payload de guardarUsuario
if (!js.includes("dni: document.getElementById('usuario_dni').value,")) {
    js = js.replace(
        /perfil: document\.getElementById\('perfil'\)\.value,/,
        "perfil: document.getElementById('perfil').value,\n      dni: document.getElementById('usuario_dni').value,\n      celular: document.getElementById('usuario_celular').value,"
    );
}

// c) Actualizar definición de window.editarUsuario
if (!js.includes("window.editarUsuario = function(id, nombre, correo, perfil, estado, dni, celular)")) {
    js = js.replace(
        /window\.editarUsuario = function\(id, nombre, correo, perfil, estado\) \{/,
        "window.editarUsuario = function(id, nombre, correo, perfil, estado, dni, celular) {"
    );
    js = js.replace(
        /document\.getElementById\('perfil'\)\.value = perfil;/,
        "document.getElementById('perfil').value = perfil;\n    document.getElementById('usuario_dni').value = dni;\n    document.getElementById('usuario_celular').value = celular;"
    );
}

fs.writeFileSync('frontend/js/usuarios.js', js, 'utf8');

// Bust cache again for html file
const v = Date.now();
html = fs.readFileSync('frontend/views/usuarios.html', 'utf8');
html = html.replace(/\/js\/usuarios\.js(\?v=\d+)?/g, `/js/usuarios.js?v=${v}`);
fs.writeFileSync('frontend/views/usuarios.html', html, 'utf8');

console.log('Modulo Usuarios arreglado (DNI y Celular agregados).');
