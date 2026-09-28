const fs = require('fs');
let c = fs.readFileSync('frontend/js/common.js', 'utf8');
c = c.replace(/'dashboard\.html'/g, "'dashboard'");
fs.writeFileSync('frontend/js/common.js', c, 'utf8');
console.log('common.js dashboard strings fixed');
