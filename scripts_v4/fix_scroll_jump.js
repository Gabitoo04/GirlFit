const fs = require('fs');

let js = fs.readFileSync('frontend/js/common.js', 'utf8');

js = js.replace(/requestAnimationFrame\(applyScroll\);/g, '// requestAnimationFrame(applyScroll);');

fs.writeFileSync('frontend/js/common.js', js, 'utf8');

// Bust cache again just to be safe
const glob = require('fs').readdirSync;
const path = require('path');
const viewsDir = 'frontend/views';
const files = glob(viewsDir).filter(f => f.endsWith('.html'));
const v = Date.now();
files.forEach(file => {
    const filePath = path.join(viewsDir, file);
    let html = fs.readFileSync(filePath, 'utf8');
    html = html.replace(/\/js\/common\.js(\?v=\d+)?/g, `/js/common.js?v=${v}`);
    fs.writeFileSync(filePath, html, 'utf8');
});
console.log('Fixed scroll jump.');
