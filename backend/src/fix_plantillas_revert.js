const fs = require('fs');
let js = fs.readFileSync('frontend/js/rutinas.js', 'utf8');

const newAplicar = `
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
`;

const regex = /window\.aplicarPlantilla = function\(id\) \{[\s\S]*?showToast\('Plantilla cargada en la guía', 'success'\);\s*\}/;

if(regex.test(js)) {
    js = js.replace(regex, newAplicar);
    fs.writeFileSync('frontend/js/rutinas.js', js, 'utf8');
    console.log('Revertido con éxito');
}

