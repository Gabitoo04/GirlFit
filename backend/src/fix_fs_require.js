const fs = require('fs');

let server = fs.readFileSync('backend/server.js', 'utf8');

if (!server.includes("const fs = require('fs');")) {
    server = server.replace(
        "const path = require('path');", 
        "const path = require('path');\nconst fs = require('fs');"
    );
    fs.writeFileSync('backend/server.js', server, 'utf8');
    console.log('Añadido fs al servidor.');
} else {
    console.log('fs ya estaba añadido.');
}

