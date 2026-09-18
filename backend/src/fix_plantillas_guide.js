const fs = require('fs');

let js = fs.readFileSync('frontend/js/rutinas.js', 'utf8');

// The new logic for applying template -> opening the Armador Guide
const newAplicar = `
window.aplicarPlantilla = function(id) {
    const plantilla = window.PLANTILLAS.find(p => p.id === id);
    if (!plantilla) return;
    
    // 1. Cargar datos en la variable global del armador
    window.rutinaDias = JSON.parse(JSON.stringify(plantilla.dias)); // Copia profunda
    
    // 2. Colocar el nombre
    const inputNombre = document.getElementById('armadorNombreRutina');
    if(inputNombre) inputNombre.value = plantilla.nombre;
    
    // 3. Renderizar la guía visual (el armador)
    if(typeof renderizarArmador === 'function') renderizarArmador();
    
    // 4. Ocultar selector de plantillas y mostrar el Armador Avanzado
    const modalPlantillasEl = document.getElementById('modalPlantillas');
    if (modalPlantillasEl) {
        const modalP = bootstrap.Modal.getInstance(modalPlantillasEl);
        if(modalP) modalP.hide();
    }
    
    const modalArmadorEl = document.getElementById('modalArmadorRutina');
    if (modalArmadorEl) {
        const modalA = bootstrap.Modal.getInstance(modalArmadorEl) || new bootstrap.Modal(modalArmadorEl);
        modalA.show();
    }
    
    if(typeof showToast === 'function') showToast('Plantilla cargada en la guía', 'success');
}

window.guardarRutinaArmador = async function(e) {
    if(e) e.preventDefault();
    
    if(!window.rutinaDias || window.rutinaDias.length === 0) {
        if(typeof showToast === 'function') showToast('No hay días configurados', 'error');
        return;
    }
    
    const nombre = document.getElementById('armadorNombreRutina')?.value || 'Rutina Nueva';
    const id = document.getElementById('armador_rutina_id')?.value;
    
    const mapDias = {1: "Lunes", 2: "Martes", 3: "Miércoles", 4: "Jueves", 5: "Viernes", 6: "Sábado", 7: "Domingo"};
    let diasList = [];
    let musculosSet = new Set();
    
    window.rutinaDias.forEach(d => {
        diasList.push(mapDias[d.diaSemana]);
        d.musculos.forEach(m => {
            musculosSet.add(m.nombre);
        });
    });

    const data = {
        nombre: nombre,
        dias_semana: diasList.join(', '),
        grupos_musculares: Array.from(musculosSet).join(', '),
        ejercicios: JSON.stringify(window.rutinaDias),
        estado: 'Activa'
    };
    
    try {
        const url = id ? \`/api/rutinas/\${id}\` : '/api/rutinas';
        const method = id ? 'PUT' : 'POST';
        
        const res = await fetch(url, {
            method: method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        });
        
        if (res.ok) {
            const modalEl = document.getElementById('modalArmadorRutina');
            if (modalEl) {
                const modal = bootstrap.Modal.getInstance(modalEl);
                if(modal) modal.hide();
            }
            if(typeof cargarRutinas === 'function') cargarRutinas();
            if(typeof showToast === 'function') showToast('Rutina guardada correctamente', 'success');
        } else {
            if(typeof showToast === 'function') showToast('Error al guardar la rutina', 'error');
        }
    } catch(err) {
        console.error(err);
        if(typeof showToast === 'function') showToast('Error de red', 'error');
    }
}
`;

// Remove the old async aplicarPlantilla definition
const oldAplicarRegex = /async function aplicarPlantilla\(id\) \{[\s\S]*?showToast\('Plantilla guardada como Nueva Rutina', 'success'\);\s*\}[\s\S]*?catch\(err\) \{[\s\S]*?\}\s*\}/;

if(oldAplicarRegex.test(js)) {
    js = js.replace(oldAplicarRegex, newAplicar);
    fs.writeFileSync('frontend/js/rutinas.js', js, 'utf8');
    console.log('Script rutinas.js actualizado: Usar Plantilla ahora abre la Guía (Armador) y permite guardar.');
} else {
    // If regex fails for some reason, just append and it will overwrite window.aplicarPlantilla
    js += '\n\n' + newAplicar;
    fs.writeFileSync('frontend/js/rutinas.js', js, 'utf8');
    console.log('Script rutinas.js actualizado (añadido al final).');
}

