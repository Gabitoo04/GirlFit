const fs = require('fs');
let c = fs.readFileSync('frontend/views/gestion_tienda.html','utf8');
c = c.replace('</a>`n    <a href="actividad"', '</a>\n    <a href="actividad"');
fs.writeFileSync('frontend/views/gestion_tienda.html',c,'utf8');
