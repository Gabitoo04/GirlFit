let dbEjercicios = [];
let rutinaDias = []; // Array de días con sus ejercicios

document.addEventListener('DOMContentLoaded', async () => {
    try {
        const res = await fetch('/scripts/data/ejercicios.json');
        dbEjercicios = await res.json();
    } catch(e) {
        console.error('Error cargando ejercicios', e);
    }
});

// Renderizar el armador de días en el modal
function renderizarArmador() {
    const container = document.getElementById('armador-dias');
    if (!container) return;
    
    if (rutinaDias.length === 0) {
        container.innerHTML = '<div class="text-center text-muted my-4"><i class="fas fa-dumbbell fa-3x mb-3"></i><p>No hay días configurados. Puedes añadir un día manualmente o usar una plantilla científica.</p></div>';
        return;
    }

    const mapDias = {1: "Lunes", 2: "Martes", 3: "Miércoles", 4: "Jueves", 5: "Viernes", 6: "Sábado", 7: "Domingo"};

    let html = '<div class="accordion" id="accordionDias">';
    rutinaDias.sort((a,b) => a.diaSemana - b.diaSemana).forEach((dia, index) => {
        const nombreDia = mapDias[dia.diaSemana] || 'Día ' + dia.diaSemana;
        const musculos = dia.musculos.map(m => `<span class="badge bg-secondary me-1">${m.nombre}</span>`).join('');
        
        let ejerHtml = '<ul class="list-group list-group-flush mt-3">';
        dia.musculos.forEach(m => {
            m.ejercicios.forEach(e => {
                ejerHtml += `<li class="list-group-item d-flex justify-content-between align-items-center bg-transparent text-light border-secondary">
                    <span><i class="fas fa-play text-gym me-2"></i> ${e}</span>
                    <button type="button" class="btn btn-sm text-danger" onclick="eliminarEjercicio(${dia.diaSemana}, '${m.nombre}', '${e}')"><i class="fas fa-times"></i></button>
                </li>`;
            });
        });
        ejerHtml += '</ul>';

        html += `
        <div class="accordion-item bg-dark text-light border-secondary mb-2" style="border-radius: 8px; overflow: hidden;">
            <h2 class="accordion-header" id="heading${index}">
                <button class="accordion-button collapsed bg-dark text-light" type="button" data-bs-toggle="collapse" data-bs-target="#collapse${index}">
                    <strong class="me-3" style="color: var(--gf-pink);">${nombreDia}</strong> ${musculos}
                </button>
            </h2>
            <div id="collapse${index}" class="accordion-collapse collapse" data-bs-parent="#accordionDias">
                <div class="accordion-body">
                    ${ejerHtml}
                    <div class="mt-3 text-end">
                        <button type="button" class="btn btn-sm btn-outline-danger" onclick="eliminarDia(${dia.diaSemana})">Eliminar Día</button>
                    </div>
                </div>
            </div>
        </div>`;
    });
    html += '</div>';
    
    container.innerHTML = html;
}

function abrirSelectorPlantillas() {
    const modal = new bootstrap.Modal(document.getElementById('modalPlantillas'));
    
    const container = document.getElementById('lista-plantillas');
    let html = '<div class="row">';
    
    window.PLANTILLAS.forEach(p => {
        html += `
        <div class="col-md-6 mb-3">
            <div class="card bg-dark text-light border-secondary h-100">
                <div class="card-body">
                    <h5 class="card-title fw-bold" style="color: var(--gf-pink);">${p.nombre}</h5>
                    <h6 class="card-subtitle mb-2 text-warning">${p.nivel}</h6>
                    <p class="card-text small">${p.resumen}</p>
                    <button type="button" class="btn btn-sm btn-gym w-100" onclick="aplicarPlantilla('${p.id}')">Usar esta Plantilla</button>
                </div>
            </div>
        </div>`;
    });
    html += '</div>';
    container.innerHTML = html;
    
    modal.show();
}

function aplicarPlantilla(id) {
    const plantilla = window.PLANTILLAS.find(p => p.id === id);
    if (!plantilla) return;
    
    rutinaDias = JSON.parse(JSON.stringify(plantilla.dias)); // Copia profunda
    document.getElementById('nombreRutina').value = plantilla.nombre;
    
    renderizarArmador();
    const modal = bootstrap.Modal.getInstance(document.getElementById('modalPlantillas'));
    modal.hide();
    
    if(typeof showToast === 'function') showToast('Plantilla aplicada correctamente', 'success');
}

function eliminarEjercicio(diaSemana, musculoNombre, ejercicioNombre) {
    const dia = rutinaDias.find(d => d.diaSemana === diaSemana);
    if(dia) {
        const musculo = dia.musculos.find(m => m.nombre === musculoNombre);
        if(musculo) {
            musculo.ejercicios = musculo.ejercicios.filter(e => e !== ejercicioNombre);
            if(musculo.ejercicios.length === 0) {
                dia.musculos = dia.musculos.filter(m => m.nombre !== musculoNombre);
            }
        }
        if(dia.musculos.length === 0) {
            rutinaDias = rutinaDias.filter(d => d.diaSemana !== diaSemana);
        }
    }
    renderizarArmador();
}

function eliminarDia(diaSemana) {
    rutinaDias = rutinaDias.filter(d => d.diaSemana !== diaSemana);
    renderizarArmador();
}

// Interceptar abrir modal para limpiar el estado
const oldAbrir = window.abrirModalCrearRutina;
window.abrirModalCrearRutina = function() {
    rutinaDias = [];
    renderizarArmador();
    if(oldAbrir) oldAbrir();
}

