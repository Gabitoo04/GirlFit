const fs = require('fs');

let html = fs.readFileSync('frontend/views/rutinas.html', 'utf8');

const regex = /<script src="\/js\/rutinas\.js(.*?)"\><\/script>/;
if (regex.test(html)) {
    const timestamp = new Date().getTime();
    html = html.replace(regex, `<script src="/js/rutinas.js?v=${timestamp}"></script>`);
    fs.writeFileSync('frontend/views/rutinas.html', html, 'utf8');
    console.log('Cache busting agregado a rutinas.js');
}

