const fs = require('fs');
const path = require('path');

const viewsDir = 'frontend/views';
const files = fs.readdirSync(viewsDir).filter(f => f.endsWith('.html'));

let count = 0;

files.forEach(file => {
    const filePath = path.join(viewsDir, file);
    let html = fs.readFileSync(filePath, 'utf8');
    
    // Si metimos logo.png, lo cambiamos a favicon.png
    if (html.includes('href="/img/logo.png" type="image/png"')) {
        html = html.replace('href="/img/logo.png"', 'href="/img/favicon.png"');
        fs.writeFileSync(filePath, html, 'utf8');
        count++;
    } else if (!html.includes('rel="icon"')) {
        html = html.replace(
            /(<title>.*<\/title>)/i,
            '$1\n  <link rel="icon" href="/img/favicon.png" type="image/png">'
        );
        fs.writeFileSync(filePath, html, 'utf8');
        count++;
    }
});

console.log('Favicon.png inyectado/corregido en ' + count + ' archivos.');
