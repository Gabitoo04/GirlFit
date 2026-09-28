const fs = require('fs');

const filesToFix = [
    'frontend/views/asistencias.html',
    'frontend/views/clientes.html',
    'frontend/views/inscripcion.html'
];

filesToFix.forEach(file => {
    let content = fs.readFileSync(file, 'utf8');
    // Replace script src
    content = content.replace(/<script src="\.\.\/js\/main\.js"><\/script>/g, '<script src="/js/common.js"></script>');
    
    // Also inject ?v timestamp to bypass cache
    const v = Date.now();
    content = content.replace(/\/js\/common\.js(\?v=\d+)?/g, `/js/common.js?v=${v}`);
    fs.writeFileSync(file, content, 'utf8');
    console.log(`Fixed ${file}`);
});
