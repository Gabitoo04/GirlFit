let dbEjercicios = [];
let rutinaDias = []; // Array de días con sus ejercicios

// Foto de portada de cada ejercicio con guía: { 'Sentadilla con barra': { foto, musculo } }
let fotosEjercicios = {};
const fotosListas = fetch('/api/publico/ejercicios/fotos').then(r => r.json()).then(d => { fotosEjercicios = d || {}; }).catch(() => {});
const DIAS_SEMANA = { 1: 'Lunes', 2: 'Martes', 3: 'Miércoles', 4: 'Jueves', 5: 'Viernes', 6: 'Sábado', 7: 'Domingo' };

// Miniatura del ejercicio (o un ícono si aún no tiene foto)
function miniaturaEjercicio(nombre, lado = 44) {
    const f = fotosEjercicios[nombre];
    return f
        ? `<img src="${escaparHTML(f.foto)}" alt="" loading="lazy" class="rounded flex-shrink-0" style="width:${lado}px;height:${lado}px;object-fit:cover;">`
        : `<span class="rounded d-inline-flex align-items-center justify-content-center flex-shrink-0 bg-light text-muted" style="width:${lado}px;height:${lado}px;"><i class="fas fa-dumbbell"></i></span>`;
}

// Fila de un ejercicio: foto, nombre, músculo y botón de guía (extra: botones a la derecha)
function filaEjercicio(nombre, musculo, extra = '') {
    return `<li class="list-group-item d-flex align-items-center gap-2 bg-transparent text-dark border">
        ${miniaturaEjercicio(nombre)}
        <span class="flex-grow-1 lh-sm">${escaparHTML(nombre)}${musculo ? `<br><small class="text-muted">${escaparHTML(musculo)}</small>` : ''}</span>
        <span class="text-nowrap"><button type="button" class="btn btn-sm text-secondary" title="Cómo se hace y qué músculos trabaja" data-on-click="verGuiaEjercicio" data-args="${accionArgs(String(nombre))}"><i class="fas fa-info-circle"></i></button>${extra}</span>
    </li>`;
}

// Tira de fotos de los primeros ejercicios (vista rápida de una plantilla o rutina)
function tiraFotos(nombres, max = 6) {
    const conFoto = [...new Set(nombres)].filter(n => fotosEjercicios[n]);
    if (!conFoto.length) return '';
    const resto = conFoto.length - max;
    return `<div class="d-flex flex-wrap gap-1 mb-2">${conFoto.slice(0, max).map(n => `<span title="${escaparHTML(n)}">${miniaturaEjercicio(n, 52)}</span>`).join('')}${resto > 0 ? `<span class="rounded bg-light text-muted small d-inline-flex align-items-center justify-content-center" style="width:52px;height:52px;">+${resto}</span>` : ''}</div>`;
}

document.addEventListener('DOMContentLoaded', async () => {
    try {
        const res = await fetch('/js/data/ejercicios.json');
        dbEjercicios = await res.json();
    } catch(e) {
        console.error('Error cargando ejercicios', e);
    }
});

// Guía de un ejercicio: fotos (inicio y final), pasos y mapa de los músculos que trabaja
window.verGuiaEjercicio = async function(nombre) {
    try {
        const res = await fetch('/api/publico/ejercicios/guia?nombre=' + encodeURIComponent(nombre));
        const g = await res.json();
        if (!res.ok) throw new Error(g.error || 'No se encontró el ejercicio');
        Swal.fire({
            title: escaparHTML(g.nombre), width: 760, confirmButtonText: 'Cerrar',
            html: `<div class="text-start">
                ${g.fotos.length ? `<div class="row g-2 mb-3">${g.fotos.map((f, i) => `<div class="col-6 text-center"><img src="${escaparHTML(f)}" class="img-fluid rounded" alt="${i ? 'Final' : 'Inicio'}"><div class="small text-muted">${i ? 'Final' : 'Inicio'}</div></div>`).join('')}</div>` : ''}
                <div class="row g-3 align-items-start">
                  <div class="col-md-5 text-center">${MapaCuerpo.svg(g.musculo, g.secundarios)}<div class="small text-muted">${MapaCuerpo.leyenda()}</div></div>
                  <div class="col-md-7 small">
                    <p class="mb-1"><b>Trabaja:</b> ${escaparHTML(g.musculo)}</p>
                    ${g.secundarios.length ? `<p class="mb-1"><b>También:</b> ${escaparHTML(g.secundarios.join(', '))}</p>` : ''}
                    <p><b>Equipo:</b> ${escaparHTML(g.equipo || '-')}</p>
                    ${g.pasos ? `<ol class="ps-3">${g.pasos.map(p => `<li class="mb-1">${escaparHTML(p)}</li>`).join('')}</ol>` : '<p class="text-muted">Este ejercicio aún no tiene pasos escritos: muéstrale la técnica a la clienta.</p>'}
                  </div>
                </div>
                ${g.fuente_fotos ? `<p class="small text-muted mt-2 mb-0">Fotos: ${escaparHTML(g.fuente_fotos)}.</p>` : ''}
            </div>`
        });
    } catch (e) { Swal.fire('Guía no disponible', e.message, 'info'); }
};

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
        const musculos = dia.musculos.map(m => `<span class="badge bg-secondary me-1">${escaparHTML(m.nombre)}</span>`).join('');

        let ejerHtml = '<ul class="list-group list-group-flush mt-3">';
        dia.musculos.forEach(m => {
            m.ejercicios.forEach(e => {
                ejerHtml += filaEjercicio(e, m.nombre,
                    `<button type="button" class="btn btn-sm text-danger" title="Quitar" data-on-click="eliminarEjercicio" data-args="${accionArgs(dia.diaSemana, String(m.nombre), String(e))}"><i class="fas fa-times"></i></button>`);
            });
        });
        ejerHtml += '</ul>';

        html += `
        <div class="accordion-item bg-white text-dark border mb-2" style="border-radius: 8px; overflow: hidden;">
            <h2 class="accordion-header" id="heading${index}">
                <button class="accordion-button collapsed bg-light text-dark" type="button" data-bs-toggle="collapse" data-bs-target="#collapse${index}">
                    <strong class="me-3" style="color: var(--gf-pink);">${nombreDia}</strong> ${musculos}
                </button>
            </h2>
            <div id="collapse${index}" class="accordion-collapse collapse" data-bs-parent="#accordionDias">
                <div class="accordion-body">
                    ${ejerHtml}
                    <div class="mt-3 text-end">
                        <button type="button" class="btn btn-sm btn-outline-danger" data-on-click="eliminarDia" data-args="${accionArgs(dia.diaSemana)}">Eliminar Día</button>
                    </div>
                </div>
            </div>
        </div>`;
    });
    html += '</div>';

    container.innerHTML = html;
}

async function abrirSelectorPlantillas() {
    const modal = bootstrap.Modal.getOrCreateInstance(document.getElementById('modalPlantillas'));
    await fotosListas;
    const container = document.getElementById('lista-plantillas');
    let html = '<div class="row">';

    window.PLANTILLAS.forEach((p, i) => {
        const todos = p.dias.flatMap(d => d.musculos.flatMap(m => m.ejercicios));
        const dias = [...p.dias].sort((a, b) => a.diaSemana - b.diaSemana).map(d => `
            <div class="fw-bold small mt-2 mb-1" style="color: var(--gf-pink);">${DIAS_SEMANA[d.diaSemana] || 'Día ' + d.diaSemana}</div>
            <ul class="list-group list-group-flush">${d.musculos.flatMap(m => m.ejercicios.map(e => filaEjercicio(e, m.nombre))).join('')}</ul>`).join('');
        html += `
        <div class="col-md-6 mb-3">
            <div class="card bg-white text-dark border h-100">
                <div class="card-body d-flex flex-column">
                    <h5 class="card-title fw-bold" style="color: var(--gf-pink);">${escaparHTML(p.nombre)}</h5>
                    <h6 class="card-subtitle mb-2 text-warning">${escaparHTML(p.nivel)}</h6>
                    <p class="card-text small mb-2">${escaparHTML(p.resumen)}</p>
                    ${tiraFotos(todos)}
                    <button type="button" class="btn btn-sm btn-outline-secondary w-100 mb-2" data-bs-toggle="collapse" data-bs-target="#plantilla-ej-${i}">
                        <i class="fas fa-list me-1"></i> Ver ejercicios (${new Set(todos).size})
                    </button>
                    <div class="collapse mb-2" id="plantilla-ej-${i}">${dias}</div>
                    <button type="button" class="btn btn-sm btn-gym w-100 mt-auto" data-on-click="aplicarPlantilla" data-args="${accionArgs(String(p.id))}">Usar esta Plantilla</button>
                </div>
            </div>
        </div>`;
    });
    html += '</div>';
    container.innerHTML = html;

    modal.show();
}




window.aplicarPlantilla = async function(id) {
    const plantilla = window.PLANTILLAS.find(p => p.id === id);
    if (!plantilla) return;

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
            const modalEl = document.getElementById('modalPlantillas');
            if (modalEl) {
                const modal = bootstrap.Modal.getInstance(modalEl);
                if(modal) modal.hide();
            }
            if(typeof cargarRutinas === 'function') cargarRutinas();
            if(typeof showToast === 'function') showToast('Plantilla guardada como Nueva Rutina', 'success');
        }
    } catch(err) {
        console.error(err);
    }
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
        const url = id ? `/api/rutinas/${id}` : '/api/rutinas';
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

window.abrirModalCrearRutinaBase = function() {
    const form = document.getElementById('formRutina');
    if(form) form.reset();

    const idInput = document.getElementById('rutina_id');
    if(idInput) idInput.value = '';

    const modalEl = document.getElementById('modalRutina');
    if(modalEl) {
        const modal = bootstrap.Modal.getOrCreateInstance(modalEl);
        modal.show();
    }
};

window.abrirModalCrearRutina = function() {
    abrirModalCrearRutinaBase();
    rutinaDias = [];
    renderizarArmador();
    if(oldAbrir) oldAbrir();
}




// =============================================
// GIRL FIT - Módulo de Rutinas (Tarjetas)
// =============================================

async function cargarRutinas() {
    try {
        await fotosListas;
        const res = await fetch('/api/rutinas');
        let data = await res.json();
      data = data.filter(r => r.estado !== 'Eliminada');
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

            let diasHtml = diasArr.map(d => `<span class="badge bg-light text-dark border me-1 mb-1">${d}</span>`).join('');
            let musculosHtml = musculosArr.map(m => `<span class="badge text-dark me-1 mb-1" style="background-color: var(--gf-pink);">${m}</span>`).join('');

            // Intentar parsear ejercicios si es JSON (para el formato del armador)
            let ejerciciosText = r.ejercicios || 'Sin ejercicios descritos.';
            let fotosRutina = '';
            try {
                if (ejerciciosText.startsWith('[')) {
                    const parsed = JSON.parse(ejerciciosText);
                    let exerList = [];
                    parsed.forEach(dia => {
                        dia.musculos.forEach(m => {
                            exerList.push(...m.ejercicios);
                        });
                    });
                    fotosRutina = tiraFotos(exerList, 7);
                    ejerciciosText = [...new Set(exerList)].join(', ');
                }
            } catch(e) {}

            return `
            <div class="col-md-6 mb-4">
                <div class="card h-100 shadow-sm bg-white text-dark border" style="border-radius: 12px; overflow: hidden;">
                    <div class="card-header bg-white text-dark border-bottom d-flex justify-content-between align-items-center pt-3 pb-2">
                        <h5 class="card-title fw-bold mb-0 text-truncate" title="${escaparHTML(r.nombre)}">${escaparHTML(r.nombre)}</h5>
                        ${estadoBadge}
                    </div>
                    <div class="card-body">
                        <div class="mb-3">
                            <small class="text-muted text-uppercase fw-bold d-block mb-1" style="font-size: 0.7rem;">Días de Entrenamiento</small>
                            <div>${diasHtml || '-'}</div>
                        </div>
                        <div class="mb-3">
                            <small class="text-muted text-uppercase fw-bold d-block mb-1" style="font-size: 0.7rem;">Enfoque Muscular</small>
                            <div>${musculosHtml || '-'}</div>
                        </div>
                        <div>
                            <small class="text-muted text-uppercase fw-bold d-block mb-1" style="font-size: 0.7rem;">Ejercicios Principales</small>
                            ${fotosRutina}
                            <p class="small mb-0 text-dark" style="display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden;">${escaparHTML(ejerciciosText)}</p>
                        </div>
                    </div>
                    <div class="card-footer bg-white border-top pt-2 pb-3 d-flex flex-wrap gap-2">
                        ${r.estado === 'Activa' ? `<button class="btn btn-sm btn-gym" data-on-click="abrirAsignar" data-args="${accionArgs(r.id)}"><i class="fas fa-user-plus me-1"></i> Asignar</button>` : ''}
                        <button class="btn btn-sm btn-outline-secondary" data-on-click="verClientasRutina" data-args="${accionArgs(r.id)}" title="Clientas con esta rutina"><i class="fas fa-users me-1"></i> ${r.clientas || 0}</button>
                        <button class="btn btn-sm btn-outline-primary flex-grow-1" data-on-click="editarRutina" data-args="${accionArgs(r.id)}"><i class="fas fa-edit me-1"></i> Editar</button>
                        <button class="btn btn-sm btn-outline-danger" data-on-click="eliminarRutina" data-args="${accionArgs(r.id)}"><i class="fas fa-trash"></i></button>
                    </div>
                </div>
            </div>`;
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

    container.innerHTML = destacadas.map(p => `
        <div class="card bg-white text-dark border mb-2 shadow-sm">
            <div class="card-body p-2">
                <h6 class="fw-bold mb-1 text-truncate" style="color: var(--gf-pink); font-size: 0.85rem;" title="${escaparHTML(p.nombre)}">${escaparHTML(p.nombre)}</h6>
                <div class="d-flex justify-content-between align-items-center">
                    <span class="badge bg-secondary" style="font-size: 0.65rem;">${p.nivel}</span>
                    <button class="btn btn-sm btn-gym p-1 px-2" style="font-size: 0.7rem;" data-on-click="aplicarPlantilla" data-args="${accionArgs(String(p.id))}">Usar</button>
                </div>
            </div>
        </div>
    `).join('');
}

// Hook into DOMContentLoaded
document.addEventListener('DOMContentLoaded', () => {
    cargarRutinas();
    // Use setTimeout to ensure window.PLANTILLAS is loaded from data/plantillas.js
    setTimeout(renderizarPlantillasSidebar, 300);
});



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
        const res = await fetch(id ? `/api/rutinas/${id}` : '/api/rutinas', {
            method: id ? 'PUT' : 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        });
        if (res.ok) {
            const modalEl = document.getElementById('modalRutina');
            if(modalEl) {
                const modal = bootstrap.Modal.getOrCreateInstance(modalEl);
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

    let ejerciciosText = r.ejercicios || '';
    try {
        if (ejerciciosText.startsWith('[')) {
            const parsed = JSON.parse(ejerciciosText);
            let lines = [];
            const mapDias = {1: "Lunes", 2: "Martes", 3: "Miércoles", 4: "Jueves", 5: "Viernes", 6: "Sábado", 7: "Domingo"};
            parsed.forEach(dia => {
                lines.push(`--- ${mapDias[dia.diaSemana] || 'Día'} ---`);
                dia.musculos.forEach(m => {
                    lines.push(`${m.nombre}: ${m.ejercicios.join(', ')}`); // va a un textarea (.value): texto plano, sin escapar
                });
                lines.push('');
            });
            ejerciciosText = lines.join('\n').trim();
        }
    } catch(e) {}
    document.getElementById('ejerciciosRutina').value = ejerciciosText;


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

    const modal = bootstrap.Modal.getOrCreateInstance(document.getElementById('modalRutina'));
    modal.show();
}

window.eliminarRutina = async function(id) {
    const confirmResult = await Swal.fire({
        title: 'Confirmación',
        text: '¿Estás seguro de eliminar esta rutina?',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: 'var(--gf-pink)',
        cancelButtonColor: '#6c757d',
        confirmButtonText: 'Sí, continuar',
        cancelButtonText: 'Cancelar'
    });
    if (!confirmResult.isConfirmed) return;
    try {
        const res = await fetch(`/api/rutinas/${id}`, { method: 'DELETE' });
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



// =============================================
// RUTINAS ASIGNADAS A CLIENTAS
// =============================================
const hoyLocal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
let buscarClientaTimer = null;

window.abrirAsignar = function (rutinaId) {
    const r = (window._rutinasData || []).find(x => x.id === rutinaId);
    if (!r) return;
    document.getElementById('formAsignar').reset();
    document.getElementById('tituloAsignar').textContent = `Asignar "${r.nombre}"`;
    document.getElementById('asig_rutina').value = r.id;
    document.getElementById('asig_cliente').value = '';
    document.getElementById('asig_resultados').innerHTML = '';
    document.getElementById('asig_elegida').classList.add('d-none');
    document.getElementById('asig_desde').value = hoyLocal();
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalAsignar')).show();
    setTimeout(() => document.getElementById('asig_buscar').focus(), 400);
};

window.elegirClientaRutina = function (id, nombre, documento, actual) {
    document.getElementById('asig_cliente').value = id;
    document.getElementById('asig_resultados').innerHTML = '';
    document.getElementById('asig_buscar').value = nombre;
    const caja = document.getElementById('asig_elegida');
    caja.innerHTML = `<i class="fas fa-user-check text-success me-2"></i><strong>${escaparHTML(nombre)}</strong> · DNI ${escaparHTML(documento || '-')}` +
        (actual ? `<div class="small text-muted mt-1">Rutina actual: ${escaparHTML(actual)} (pasará a su historial)</div>` : '');
    caja.classList.remove('d-none');
};

async function buscarClientaRutina() {
    const q = document.getElementById('asig_buscar').value.trim();
    const lista = document.getElementById('asig_resultados');
    document.getElementById('asig_cliente').value = '';
    document.getElementById('asig_elegida').classList.add('d-none');
    if (q.length < 2) { lista.innerHTML = ''; return; }
    try {
        const res = await fetch('/api/rutinas/clientas?q=' + encodeURIComponent(q));
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        lista.innerHTML = data.length ? data.map(c => `
            <button type="button" class="list-group-item list-group-item-action" data-on-click="elegirClientaRutina" data-args="${accionArgs(c.id, c.nombre, c.documento || '', c.rutina_actual || '')}">
                <strong>${escaparHTML(c.nombre)}</strong> <small class="text-muted">DNI ${escaparHTML(c.documento || '-')}</small>
                ${c.rutina_actual ? `<small class="d-block text-muted">Rutina actual: ${escaparHTML(c.rutina_actual)}</small>` : ''}
            </button>`).join('') : '<div class="list-group-item text-muted small">Sin resultados (solo clientas activas)</div>';
    } catch (e) {
        lista.innerHTML = '<div class="list-group-item text-danger small">No se pudo buscar</div>';
    }
}

window.verClientasRutina = async function (rutinaId) {
    const r = (window._rutinasData || []).find(x => x.id === rutinaId);
    document.getElementById('tituloClientasRutina').textContent = `Clientas con "${r ? r.nombre : 'la rutina'}"`;
    const cuerpo = document.getElementById('cuerpoClientasRutina');
    cuerpo.innerHTML = '<p class="text-center text-muted py-3">Cargando...</p>';
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalClientasRutina')).show();
    try {
        const res = await fetch(`/api/rutinas/asignaciones?rutina_id=${rutinaId}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        cuerpo.innerHTML = !data.length ? '<p class="text-center text-muted py-3">Ninguna clienta tiene esta rutina todavía.</p>' : `
            <table class="table table-sm align-middle mb-0">
              <thead><tr><th>Clienta</th><th>Desde</th><th>Hasta</th><th>Indicaciones</th><th>Asignó</th><th></th></tr></thead>
              <tbody>${data.map(a => `
                <tr class="${a.estado === 'Activa' ? '' : 'text-muted'}">
                  <td>${escaparHTML(a.cliente)}<div class="small text-muted">DNI ${escaparHTML(a.documento || '-')}</div></td>
                  <td class="small">${a.desde.split('-').reverse().join('/')}</td>
                  <td class="small">${a.hasta ? a.hasta.split('-').reverse().join('/') : '<span class="badge bg-success">Activa</span>'}</td>
                  <td class="small">${escaparHTML(a.observaciones || '-')}</td>
                  <td class="small">${escaparHTML(a.asignado_por || '-')}</td>
                  <td>${a.estado === 'Activa' ? `<button class="btn btn-sm btn-outline-danger" data-on-click="finalizarAsignacion" data-args="${accionArgs(a.id, rutinaId)}">Terminar</button>` : ''}</td>
                </tr>`).join('')}</tbody>
            </table>`;
    } catch (e) {
        cuerpo.innerHTML = '<p class="text-center text-danger py-3">No se pudo cargar la lista</p>';
    }
};

window.finalizarAsignacion = async function (id, rutinaId) {
    const r = await Swal.fire({ icon: 'question', title: 'Terminar rutina', text: 'La clienta quedará sin esta rutina (se guarda en su historial).', showCancelButton: true, confirmButtonText: 'Terminar', cancelButtonText: 'Cancelar' });
    if (!r.isConfirmed) return;
    const res = await fetch(`/api/rutinas/asignaciones/${id}/finalizar`, { method: 'PUT' });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return Swal.fire('No se pudo', d.error || 'Intenta de nuevo', 'warning');
    showToast('Rutina terminada', 'success');
    verClientasRutina(rutinaId);
    cargarRutinas();
};

document.addEventListener('DOMContentLoaded', () => {
    const buscar = document.getElementById('asig_buscar');
    if (buscar) buscar.addEventListener('input', () => { clearTimeout(buscarClientaTimer); buscarClientaTimer = setTimeout(buscarClientaRutina, 250); });
    const form = document.getElementById('formAsignar');
    if (!form) return;
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const cliente_id = document.getElementById('asig_cliente').value;
        if (!cliente_id) return Swal.fire('Elige una clienta', 'Busca por nombre o DNI y selecciónala de la lista.', 'info');
        const boton = document.getElementById('asig_guardar');
        boton.disabled = true;
        try {
            const res = await fetch('/api/rutinas/asignaciones', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
                rutina_id: document.getElementById('asig_rutina').value, cliente_id,
                desde: document.getElementById('asig_desde').value, observaciones: document.getElementById('asig_obs').value }) });
            const d = await res.json().catch(() => ({}));
            if (!res.ok) return Swal.fire('No se pudo asignar', d.error || 'Intenta de nuevo', 'warning');
            bootstrap.Modal.getInstance(document.getElementById('modalAsignar')).hide();
            showToast(`Rutina asignada a ${d.cliente}`, 'success');
            cargarRutinas();
        } finally { boton.disabled = false; }
    });
});
