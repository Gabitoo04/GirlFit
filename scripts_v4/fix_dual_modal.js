const fs = require('fs');

let js = fs.readFileSync('frontend/js/clientes.js', 'utf8');

const newSwal = `async function limpiarPatronesRapido(id) {
    const res = await Swal.fire({
        title: 'Restablecer Biometría',
        text: '¿Qué datos biométricos deseas borrar de este cliente?',
        icon: 'question',
        showDenyButton: true,
        showCancelButton: true,
        confirmButtonColor: '#f192b9',
        denyButtonColor: '#6f42c1',
        cancelButtonColor: '#6c757d',
        confirmButtonText: '<i class="fas fa-camera"></i> Solo Rostro',
        denyButtonText: '<i class="fas fa-fingerprint"></i> Solo Huella',
        cancelButtonText: 'Cancelar'
    });
    
    if (res.isConfirmed) {
        try {
            await fetch(\`/api/clientes/\${id}/patrones\`, { method: 'DELETE' });
            Swal.fire('Restablecido', 'El rostro ha sido borrado exitosamente.', 'success');
            cargarClientes();
        } catch (e) {
            console.error(e);
            Swal.fire('Error', 'Ocurrió un problema', 'error');
        }
    } else if (res.isDenied) {
        try {
            await fetch(\`/api/clientes/\${id}/huellas\`, { method: 'DELETE' });
            Swal.fire('Restablecido', 'La huella ha sido borrada exitosamente.', 'success');
            cargarClientes();
        } catch (e) {
            console.error(e);
            Swal.fire('Error', 'Ocurrió un problema', 'error');
        }
    }
}
`;

const parts = js.split('async function limpiarPatronesRapido(id) {');
if (parts.length > 1) {
    js = parts[0] + newSwal;
    fs.writeFileSync('frontend/js/clientes.js', js, 'utf8');
    console.log('Fixed clientes.js');
}

// Actualizar la caché del frontend
let html = fs.readFileSync('frontend/views/clientes.html', 'utf8');
const v = Date.now();
html = html.replace(/\/js\/clientes\.js(\?v=\d+)?/g, `/js/clientes.js?v=${v}`);
fs.writeFileSync('frontend/views/clientes.html', html, 'utf8');
