const fs = require('fs');

// 1. Eliminar de dashboard.html
let html = fs.readFileSync('frontend/views/dashboard.html', 'utf8');
html = html.replace(
    /<button class="btn btn-biometria" onclick="vincularBiometria\(\)" id="btn-biometria">[\s\S]*?<\/button>/,
    ''
);
fs.writeFileSync('frontend/views/dashboard.html', html, 'utf8');

// 2. Eliminar la función en auth.js (opcional, pero limpio)
// Ya que la biometría al admin no se usará, la función vincularBiometria queda obsoleta para este botón.
let js = fs.readFileSync('frontend/js/auth.js', 'utf8');
if (js.includes('async function vincularBiometria() {')) {
    js = js.replace(/async function vincularBiometria\(\) \{[\s\S]*?showToast\('Error al vincular biométrico', 'error'\);\n\s*\}\n\}/, '/* Funcionalidad de vincular biometría de admin eliminada */');
    fs.writeFileSync('frontend/js/auth.js', js, 'utf8');
}

console.log('Botón de biometría eliminado del dashboard.');
