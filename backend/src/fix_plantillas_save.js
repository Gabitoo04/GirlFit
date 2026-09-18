const fs = require('fs');

// --- 1. CLEAN UP HTML ---
let html = fs.readFileSync('frontend/views/rutinas.html', 'utf8');

const leftoverSidebarRegex = /<div class="card bg-dark text-light border-secondary sticky-top"[\s\S]*?<\/div>\s*<\/div>\s*<\/div>\s*<\/div>/;
// Wait, the safest way is to just find the exact block and replace it with nothing.
const badSidebarStr = `
            <div class="card bg-dark text-light border-secondary sticky-top" style="top: 20px;">
              <div class="card-header border-secondary">
                <h5 class="fw-bold mb-0" style="color: var(--gf-yellow);"><i class="fas fa-flask me-2"></i> Plantillas Rǭpidas</h5>
              </div>
              <div class="card-body p-2" id="sidebar-plantillas">
                <div class="text-center small text-muted my-3">Cargando plantillas...</div>
              </div>
              <div class="card-footer border-secondary text-center">
                <button class="btn btn-sm btn-outline-light w-100" onclick="abrirSelectorPlantillas()">Ver todas las plantillas</button>
              </div>
            </div>`;
// Just remove anything matching the sticky-top card for plantillas
html = html.replace(/<div class="card bg-dark text-light border-secondary sticky-top"[\s\S]*?<\/button>\s*<\/div>\s*<\/div>/, '');

fs.writeFileSync('frontend/views/rutinas.html', html, 'utf8');


// --- 2. FIX JS APLICAR PLANTILLA ---
let js = fs.readFileSync('frontend/js/rutinas.js', 'utf8');

const newAplicarPlantilla = `
async function aplicarPlantilla(id) {
    const plantilla = window.PLANTILLAS.find(p => p.id === id);
    if (!plantilla) return;
    
    // Preparar datos para autoguardar la rutina basada en la plantilla
    const mapDias = {1: "Lunes", 2: "Martes", 3: "Miércoles", 4: "Jueves", 5: "Viernes", 6: "Sábado", 7: "Domingo"};
    
    let diasList = [];
    let musculosSet = new Set();
    
    plantilla.dias.forEach(d => {
        diasList.push(mapDias[d.diaSemana]);
        d.musculos.forEach(m => {
            musculosSet.add(m.nombre);
        });
    });

    const data = {
        nombre: plantilla.nombre,
        dias_semana: diasList.join(', '),
        grupos_musculares: Array.from(musculosSet).join(', '),
        ejercicios: JSON.stringify(plantilla.dias),
        estado: 'Activa'
    };
    
    try {
        const res = await fetch('/api/rutinas', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        });
        
        if (res.ok) {
            // Cerrar el modal de plantillas si está abierto
            const modalEl = document.getElementById('modalPlantillas');
            if (modalEl) {
                const modal = bootstrap.Modal.getInstance(modalEl);
                if(modal) modal.hide();
            }
            
            // Recargar la tabla/tarjetas
            if(typeof cargarRutinas === 'function') cargarRutinas();
            
            if(typeof showToast === 'function') showToast('Plantilla guardada como Nueva Rutina', 'success');
        } else {
            if(typeof showToast === 'function') showToast('Error al guardar la plantilla', 'error');
        }
    } catch(err) {
        console.error(err);
        if(typeof showToast === 'function') showToast('Error de red', 'error');
    }
}
`;

const oldFuncRegex = /function aplicarPlantilla\(id\) \{[\s\S]*?showToast\('Plantilla aplicada correctamente', 'success'\);\s*\}/;

if (oldFuncRegex.test(js)) {
    js = js.replace(oldFuncRegex, newAplicarPlantilla);
    fs.writeFileSync('frontend/js/rutinas.js', js, 'utf8');
    console.log('JS actualizado correctamente.');
} else {
    console.log('No se pudo encontrar aplicarPlantilla en el JS');
}

