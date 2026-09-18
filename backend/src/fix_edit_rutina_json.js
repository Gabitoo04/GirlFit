const fs = require('fs');

let js = fs.readFileSync('frontend/js/rutinas.js', 'utf8');

const regex = /document\.getElementById\('ejerciciosRutina'\)\.value = r\.ejercicios \|\| '';/g;

const replacement = `
    let ejerciciosText = r.ejercicios || '';
    try {
        if (ejerciciosText.startsWith('[')) {
            const parsed = JSON.parse(ejerciciosText);
            let lines = [];
            const mapDias = {1: "Lunes", 2: "Martes", 3: "Miércoles", 4: "Jueves", 5: "Viernes", 6: "Sábado", 7: "Domingo"};
            parsed.forEach(dia => {
                lines.push(\`--- \${mapDias[dia.diaSemana] || 'Día'} ---\`);
                dia.musculos.forEach(m => {
                    lines.push(\`\${m.nombre}: \${m.ejercicios.join(', ')}\`);
                });
                lines.push('');
            });
            ejerciciosText = lines.join('\\n').trim();
        }
    } catch(e) {}
    document.getElementById('ejerciciosRutina').value = ejerciciosText;
`;

if (regex.test(js)) {
    js = js.replace(regex, replacement);
    fs.writeFileSync('frontend/js/rutinas.js', js, 'utf8');
    console.log('JS actualizado para parsear JSON en el modal de edición.');
} else {
    console.log('No se encontró la línea en editarRutina.');
}

