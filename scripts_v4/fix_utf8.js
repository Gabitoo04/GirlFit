const fs = require('fs');
const glob = require('glob');

function fixDoubleUTF8(text) {
    try {
        // Lógica -> LÃ³gica
        // This decodes double-utf8 back to normal.
        return Buffer.from(text, 'binary').toString('utf8');
    } catch(e) {
        return text;
    }
}

function fixFile(filePath) {
    let content = fs.readFileSync(filePath, 'binary'); // read as raw bytes
    let original = content;
    
    // First, check if it has the double-utf8 signature (Ã³)
    if (content.includes('Ã³') || content.includes('Ã¡') || content.includes('Ã')) {
        content = Buffer.from(content, 'binary').toString('utf8');
    }

    // Now fix the U+FFFD characters
    // Convert back to utf8 string to do replace
    let text = fs.readFileSync(filePath, 'utf8');
    if (text.includes('Ã³')) {
        // If it was double utf8, the previous block didn't apply to the 'text' var, so let's use the fixed one
        text = content;
    }

    const replacements = {
        'Gesti\uFFFDn': 'Gestión',
        'din\uFFFDmicam': 'dinámicam',
        'traci\uFFFDn': 'tración',
        'ripci\uFFFDn': 'ripción',
        'mbres\uFFFDas': 'mbresías',
        'Cat\uFFFDlogo': 'Catálogo',
        'uraci\uFFFDn': 'uración',
        'Sesi\uFFFDn': 'Sesión',
        'Galer\uFFFDa': 'Galería',
        'galer\uFFFDa': 'galería',
        'p\uFFFDgina': 'página',
        'vac\uFFFDo': 'vacío',
        'bot\uFFFDn': 'botón',
        'har\uFFFD': 'hará',
        'C\uFFFDmara': 'Cámara',
        'Gestin': 'Gestión',
        'dinmicam': 'dinámicam',
        'tracin': 'tración',
        'ripcin': 'ripción',
        'mbresas': 'mbresías',
        'Catlogo': 'Catálogo',
        'uracin': 'uración',
        'Sesin': 'Sesión',
        'Galera': 'Galería',
        'galera': 'galería',
        'pgina': 'página',
        'vaco': 'vacío',
        'botn': 'botón',
        'har': 'hará',
        'Cmara': 'Cámara',
        'Atencin': 'Atención',
        'Biometra': 'Biometría',
        'biometra': 'biometría',
        '': 'í', // Catch all remaining  (might be risky, but usually i or o)
    };

    for (let bad in replacements) {
        text = text.split(bad).join(replacements[bad]);
    }
    
    // Fix any remaining manually known
    text = text.replace(/Gestin/g, 'Gestión');
    text = text.replace(/Atencin/g, 'Atención');

    fs.writeFileSync(filePath, text, 'utf8');
}

const files = [
    'frontend/views/gestion_tienda.html',
    'frontend/js/common.js',
    'frontend/js/auth.js',
    'frontend/js/gestion_tienda.js'
];

files.forEach(f => {
    if(fs.existsSync(f)) {
        fixFile(f);
        console.log(`Fixed ${f}`);
    }
});
