let dbEjercicios = [];
window.rutinaDias = []; // Array de d�as con sus ejercicios

document.addEventListener('DOMContentLoaded', async () => {
    try {
        const res = await fetch('/scripts/data/ejercicios.json');
        dbEjercicios = await res.json();
    } catch(e) {
        console.error('Error cargando ejercicios', e);
    }
});

// Renderizar el armador de d�as en el modal
function renderizarArmador() {
    const container = document.getElementById('armador-dias');
    if (!container) return;
    
    if (window.rutinaDias.length === 0) {
        container.innerHTML = '<div class="text-center text-muted my-4"><i class="fas fa-dumbbell fa-3x mb-3"></i><p>No hay d�as configurados. Puedes a�adir un d�a manualmente o usar una plantilla cient�fica.</p></div>';
        return;
    }

    const mapDias = {1: "Lunes", 2: "Martes", 3: "Mi�rcoles", 4: "Jueves", 5: "Viernes", 6: "S�bado", 7: "Domingo"};

    let html = '<div class="accordion" id="accordionDias">';
    window.rutinaDias.sort((a,b) => a.diaSemana - b.diaSemana).forEach((dia, index) => {
        const nombreDia = mapDias[dia.diaSemana] || 'D�a ' + dia.diaSemana;
        const musculos = dia.musculos.map(m => `<span class="badge bg-second\u00EDary me-1">${m.nombre}</span>`).join('');
        
        let ejerHtml = '<div class="accordion accordion-flush mt-3" id="ejerciciosDay${dia.diaSemana}">';
        let exerIndex = 0;
        dia.musculos.forEach(m => {
            m.ejercicios.forEach(e => {
                exerIndex++;
                const exId = `collapse${dia.diaSemana}_${exerIndex}`;
                
                // Buscar informacion enriquecid\u00EDa del ejercicio en dbEjercicios
                const dbInfo = dbEjercicios.find(x => x.nombre === e) || {};
                const equipo = dbInfo.equipo || 'Equipamiento est�nd\u00EDar';
                const secund\u00EDarios = (dbInfo.secund\u00EDarios && dbInfo.secund\u00EDarios.length > 0) ? dbInfo.secund\u00EDarios.join(', ') : 'Ninguno';
                
                // Generar gu�as b�sicas autom�ticas
                const guia = `Mant�n la postura firme y controlad\u00EDa. Enf�cate en la contracci�n de <strong>${m.nombre}</strong> durante la fase conc�ntrica y resiste el peso en la fase exc�ntrica. Evita balanceos innecesarios para prevenir lesiones.`;
                
                ejerHtml += `
                <div class="accordion-item bg-transparent border-second\u00EDary" style="border: 1px solid #333; border-radius: 8px; margin-bottom: 8px; overflow: hidden;">
                    <h2 class="accordion-header">
                        <div class="d-flex w-100 bg-dark align-items-center justify-content-between p-2">
                            <button class="accordion-button collapsed bg-transparent text-light shadow-none w-auto flex-grow-1 py-2" type="button" data-bs-toggle="collapse" data-bs-target="#${exId}">
                                <span><i class="fas fa-play text-gym me-2"></i> <strong>${e}</strong></span>
                            </button>
                            <button type="button" class="btn btn-sm text-d\u00EDanger mx-2" onclick="eliminarEjercicio(${dia.diaSemana}, '${m.nombre}', '${e}')" title="Quitar Ejercicio">
                                <i class="fas fa-times"></i>
                            </button>
                        </div>
                    </h2>
                    <div id="${exId}" class="accordion-collapse collapse" data-bs-parent="#ejerciciosDay${dia.diaSemana}">
                        <div class="accordion-body bg-black text-light p-3 border-top border-second\u00EDary">
                            <div class="row text-light small mb-2" style="opacity: 0.85;">
                                <div class="col-6"><i class="fas fa-bullseye text-primary me-1"></i> <strong>Principal:</strong> ${m.nombre}</div>
                                <div class="col-6"><i class="fas fa-shield-alt text-info me-1"></i> <strong>Secund\u00EDario:</strong> ${secund\u00EDarios}</div>
                                <div class="col-12 mt-1"><i class="fas fa-dumbbell text-warning me-1"></i> <strong>Equipo:</strong> ${equipo}</div>
                            </div>
                            <div class="p-2 mt-2" style="background: rgba(255,255,255,0.05); border-left: 3px solid var(--gf-pink); border-radius: 4px;">
                                <span class="d-block fw-bold mb-1 text-light"><i class="fas fa-info-circle me-1"></i> Gu�a de Ejecuci�n:</span>
                                <span class="text-light small" style="line-height: 1.4; opacity: 0.85;">${guia}</span>
                            </div>
                        </div>
                    </div>
                </div>`;
            });
        });
        ejerHtml += '</div>';
        
        html += `
        <div class="accordion-item bg-dark border-second\u00EDary mb-2">
            <h2 class="accordion-header" id="heading${index}">
                <button class="accordion-button collapsed bg-dark text-light border-second\u00EDary" type="button" data-bs-toggle="collapse" data-bs-target="#collapse${index}">
                    <div class="d-flex justify-content-between w-100 align-items-center me-3">
                        <span class="fw-bold fs-5 text-uppercase" style="color: var(--gf-pink);">${nombreDia}</span>
                        <div>${musculos}</div>
                    </div>
                </button>
            </h2>
            <div id="collapse${index}" class="accordion-collapse collapse" data-bs-parent="#accordionDias">
                <div class="accordion-body text-light">
                    <div class="mb-3 d-flex justify-content-between align-items-center">
                        <h6 class="fw-bold mb-0">Ejercicios del d�a</h6>
                        <button type="button" class="btn btn-sm btn-outline-gym" onclick="abrirSelectorEjercicios(${dia.diaSemana})">
                            <i class="fas fa-plus"></i> A�adir Ejercicio
                        </button>
                    </div>
                    ${ejerHtml}
                    <div class="text-end mt-3">
                        <button type="button" class="btn btn-sm btn-outline-d\u00EDanger" onclick="eliminarDia(${dia.diaSemana})">
                            <i class="fas fa-trash me-1"></i> Eliminar D�a Completo
                        </button>
                    </div>
                </div>
            </div>
        </div>
        `;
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
            <div class="card bg-dark text-light border-second\u00EDary h-100">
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
    
    // Configurar estado
    window.rutinaDias = JSON.parse(JSON.stringify(plantilla.dias));
    document.getElementById('armador_rutina_id').value = '';
    document.getElementById('armadorNombreRutina').value = plantilla.nombre;
    
    // Renderizar
    renderizarArmador();
    
    // Cerrar el selector
    const modalP = bootstrap.Modal.getInstance(document.getElementById('modalPlantillas'));
    if (modalP) modalP.hide();
    
    // Abrir la ventana del armador avanzado
    const modalArmador = new bootstrap.Modal(document.getElementById('modalArmadorRutina'));
    modalArmador.show();
    
    if(typeof showToast === 'function') showToast('Plantilla lista para revisar', 'success');
}

function eliminarEjercicio(diaSemana, musculoNombre, ejercicioNombre) {
    const dia = window.rutinaDias.find(d => d.diaSemana === diaSemana);
    if(dia) {
        const musculo = dia.musculos.find(m => m.nombre === musculoNombre);
        if(musculo) {
            musculo.ejercicios = musculo.ejercicios.filter(e => e !== ejercicioNombre);
            if(musculo.ejercicios.length === 0) {
                dia.musculos = dia.musculos.filter(m => m.nombre !== musculoNombre);
            }
        }
        if(dia.musculos.length === 0) {
            window.rutinaDias = window.rutinaDias.filter(d => d.diaSemana !== diaSemana);
        }
    }
    renderizarArmador();
}

function eliminarDia(diaSemana) {
    window.rutinaDias = window.rutinaDias.filter(d => d.diaSemana !== diaSemana);
    renderizarArmador();
}

// Interceptar abrir modal para limpiar el estado
const oldAbrir = window.abrirModalCrearRutina;
window.abrirModalCrearRutina = function() {
    window.rutinaDias = [];
    renderizarArmador();
    if(oldAbrir) oldAbrir();
}

