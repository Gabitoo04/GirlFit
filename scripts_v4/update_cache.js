const fs = require('fs');
const glob = require('glob');

const v = Date.now();
const files = fs.readdirSync('frontend/views').filter(f => f.endsWith('.html'));

files.forEach(f => {
    const path = `frontend/views/${f}`;
    let content = fs.readFileSync(path, 'utf8');
    content = content.replace(/common\.js\?v=\d+/g, `common.js?v=${v}`);
    fs.writeFileSync(path, content, 'utf8');
});
console.log('Cache busters updated');
