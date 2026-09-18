const fs = require('fs');
let js = fs.readFileSync('frontend/js/rutinas.js', 'utf8');

const baseFunc = `
window.abrirModalCrearRutinaBase = function() {
    const form = document.getElementById('formRutina');
    if(form) form.reset();
    
    const idInput = document.getElementById('rutina_id');
    if(idInput) idInput.value = '';
    
    const modalEl = document.getElementById('modalRutina');
    if(modalEl) {
        const modal = bootstrap.Modal.getInstance(modalEl) || new bootstrap.Modal(modalEl);
        modal.show();
    }
};
`;

if (!js.includes('abrirModalCrearRutinaBase')) {
    js = js.replace('window.abrirModalCrearRutina = function() {', baseFunc + '\nwindow.abrirModalCrearRutina = function() {\n    abrirModalCrearRutinaBase();');
    fs.writeFileSync('frontend/js/rutinas.js', js, 'utf8');
    console.log('Función abrirModalCrearRutinaBase inyectada.');
} else {
    console.log('Función ya existe.');
}

