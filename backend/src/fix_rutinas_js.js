const fs = require('fs');
let js = fs.readFileSync('frontend/js/rutinas.js', 'utf8');

const newRenderLogic = `
// =============================================
// GIRL FIT - Módulo de Rutinas (Tarjetas)
// =============================================

async function cargarRutinas() {
    try {
        const res = await fetch('/api/rutinas');
        const data = await res.json();
        const container = document.getElementById('grid-rutinas');
        if (!container) return;
        
        if (data.length === 0) {
            container.innerHTML = '<div class="col-12 text-center text-muted py-5"><i class="fas fa-dumbbell fa-3x mb-3"></i><p>No hay rutinas creadas aún.</p></div>';
            return;
        }

        window._rutinasData = data;
        container.innerHTML = data.map(r => {
            const estadoBadge = r.estado === 'Activa' ? '<span class="badge bg-success">Activa</span>' : '<span class="badge bg-danger">Inactiva</span>';
            const diasArr = r.dias_semana ? r.dias_semana.split(',').map(d => d.trim().substring(0,3)) : [];
            const musculosArr = r.grupos_musculares ? r.grupos_musculares.split(',').map(m => m.trim()) : [];
            
            let diasHtml = diasArr.map(d => \`<span class="badge bg-dark border border-secondary me-1 mb-1">\${d}</span>\`).join('');
            let musculosHtml = musculosArr.map(m => \`<span class="badge text-dark me-1 mb-1" style="background-color: var(--gf-pink);">\${m}</span>\`).join('');

            return \`
            <div class="col-md-6 mb-4">
                <div class="card h-100 shadow-sm border-0" style="border-radius: 12px; overflow: hidden;">
                    <div class="card-header bg-dark text-white border-0 d-flex justify-content-between align-items-center pt-3 pb-2">
                        <h5 class="card-title fw-bold mb-0 text-truncate" title="\${r.nombre}">\${r.nombre}</h5>
                        \${estadoBadge}
                    </div>
                    <div class="card-body bg-light">
                        <div class="mb-3">
                            <small class="text-muted text-uppercase fw-bold d-block mb-1" style="font-size: 0.7rem;">Días de Entrenamiento</small>
                            <div>\${diasHtml || '-'}</div>
                        </div>
                        <div class="mb-3">
                            <small class="text-muted text-uppercase fw-bold d-block mb-1" style="font-size: 0.7rem;">Enfoque Muscular</small>
                            <div>\${musculosHtml || '-'}</div>
                        </div>
                        <div>
                            <small class="text-muted text-uppercase fw-bold d-block mb-1" style="font-size: 0.7rem;">Ejercicios Principales</small>
                            <p class="small mb-0 text-muted" style="display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden;">\${r.ejercicios || 'Sin ejercicios descritos.'}</p>
                        </div>
                    </div>
                    <div class="card-footer bg-white border-top-0 pt-0 pb-3 d-flex gap-2">
                        <button class="btn btn-sm btn-outline-primary flex-grow-1" onclick="editarRutina(\${r.id})"><i class="fas fa-edit me-1"></i> Editar</button>
                        <button class="btn btn-sm btn-outline-danger" onclick="eliminarRutina(\${r.id})"><i class="fas fa-trash"></i></button>
                    </div>
                </div>
            </div>\`;
        }).join('');
    } catch(e) {
        console.error('Error cargando rutinas', e);
    }
}

function renderizarPlantillasSidebar() {
    const container = document.getElementById('sidebar-plantillas');
    if (!container || !window.PLANTILLAS) return;
    
    // Tomamos solo las primeras 3 plantillas para el sidebar
    const destacadas = window.PLANTILLAS.slice(0, 3);
    
    container.innerHTML = destacadas.map(p => \`
        <div class="card bg-dark text-light border-secondary mb-2">
            <div class="card-body p-2">
                <h6 class="fw-bold mb-1 text-truncate" style="color: var(--gf-pink); font-size: 0.85rem;" title="\${p.nombre}">\${p.nombre}</h6>
                <div class="d-flex justify-content-between align-items-center">
                    <span class="badge bg-secondary" style="font-size: 0.65rem;">\${p.nivel}</span>
                    <button class="btn btn-sm btn-gym p-1 px-2" style="font-size: 0.7rem;" onclick="aplicarPlantilla('\${p.id}')">Usar</button>
                </div>
            </div>
        </div>
    \`).join('');
}

// Hook into DOMContentLoaded
document.addEventListener('DOMContentLoaded', () => {
    cargarRutinas();
    // Use setTimeout to ensure window.PLANTILLAS is loaded from data/plantillas.js
    setTimeout(renderizarPlantillasSidebar, 300);
});
`;

if (!js.includes('cargarRutinas()')) {
    fs.writeFileSync('frontend/js/rutinas.js', js + '\n\n' + newRenderLogic, 'utf8');
    console.log('Se inyectó la lógica de renderizado de tarjetas en rutinas.js');
} else {
    console.log('La lógica ya existe.');
}

