const fs = require('fs');
let js = fs.readFileSync('frontend/js/rutinas.js', 'utf8');

const crudLogic = `
// =============================================
// CRUD RUTINAS
// =============================================

async function guardarRutinaBasica(e) {
    if(e) e.preventDefault();
    
    const id = document.getElementById('rutina_id')?.value;
    const nombre = document.getElementById('nombreRutina')?.value;
    const estado = document.getElementById('estadoRutina')?.value;
    const ejercicios = document.getElementById('ejerciciosRutina')?.value;
    
    // Recolectar checkboxes
    const dias = Array.from(document.querySelectorAll('input[name="diaRutina"]:checked')).map(cb => cb.value).join(', ');
    const musculos = Array.from(document.querySelectorAll('input[name="musculoRutina"]:checked')).map(cb => cb.value).join(', ');
    
    const data = { nombre, dias_semana: dias, grupos_musculares: musculos, ejercicios, estado };
    
    try {
        const res = await fetch(id ? \`/api/rutinas/\${id}\` : '/api/rutinas', {
            method: id ? 'PUT' : 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        });
        if (res.ok) {
            const modalEl = document.getElementById('modalRutina');
            if(modalEl) {
                const modal = bootstrap.Modal.getInstance(modalEl) || new bootstrap.Modal(modalEl);
                modal.hide();
            }
            if(typeof cargarRutinas === 'function') cargarRutinas();
            if(typeof showToast === 'function') showToast(id ? 'Rutina actualizada' : 'Rutina creada', 'success');
        } else {
            if(typeof showToast === 'function') showToast('Error al guardar', 'error');
        }
    } catch(err) {
        console.error(err);
        if(typeof showToast === 'function') showToast('Error de red', 'error');
    }
}

window.editarRutina = function(id) {
    if(!window._rutinasData) return;
    const r = window._rutinasData.find(x => x.id === id);
    if(!r) return;
    
    document.getElementById('formRutina').reset();
    document.getElementById('rutina_id').value = r.id;
    document.getElementById('nombreRutina').value = r.nombre;
    document.getElementById('estadoRutina').value = r.estado;
    document.getElementById('ejerciciosRutina').value = r.ejercicios || '';
    
    // Marcar checkboxes
    if(r.dias_semana) {
        const dias = r.dias_semana.split(',').map(s=>s.trim());
        document.querySelectorAll('input[name="diaRutina"]').forEach(cb => {
            if(dias.includes(cb.value)) cb.checked = true;
        });
    }
    if(r.grupos_musculares) {
        const musculos = r.grupos_musculares.split(',').map(s=>s.trim());
        document.querySelectorAll('input[name="musculoRutina"]').forEach(cb => {
            if(musculos.includes(cb.value)) cb.checked = true;
        });
    }
    
    const modal = new bootstrap.Modal(document.getElementById('modalRutina'));
    modal.show();
}

window.eliminarRutina = async function(id) {
    if(!confirm('¿Estás seguro de eliminar esta rutina?')) return;
    try {
        const res = await fetch(\`/api/rutinas/\${id}\`, { method: 'DELETE' });
        if(res.ok) {
            if(typeof cargarRutinas === 'function') cargarRutinas();
            if(typeof showToast === 'function') showToast('Rutina eliminada', 'success');
        } else {
            if(typeof showToast === 'function') showToast('Error al eliminar', 'error');
        }
    } catch(err) {
        console.error(err);
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const formRutina = document.getElementById('formRutina');
    if(formRutina) formRutina.addEventListener('submit', guardarRutinaBasica);
});
`;

if (!js.includes('guardarRutinaBasica')) {
    fs.writeFileSync('frontend/js/rutinas.js', js + '\n\n' + crudLogic, 'utf8');
    console.log('Lógica CRUD inyectada.');
} else {
    console.log('CRUD ya existe.');
}

