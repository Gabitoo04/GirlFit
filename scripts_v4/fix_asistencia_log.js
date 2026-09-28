const fs = require('fs');

let js = fs.readFileSync('frontend/js/asistencia_live.js', 'utf8');

// Modificamos agregarLog para quitar el avatar de iniciales (que se veía como texto "GA")
const oldLog = /const initials = nombre\.substring\(0,2\)\.toUpperCase\(\);\s*const logHTML = `\s*<div class="log-item" id="latest-log">\s*<div class="log-avatar">\$\{initials\}<\/div>\s*<div class="log-details">\s*<p class="log-name d-flex justify-content-between">/;

const newLog = `const logHTML = \`
        <div class="log-item" id="latest-log" style="padding: 15px; border-bottom: 1px solid #eee;">
            <div class="log-details">
                <p class="log-name d-flex justify-content-between fw-bold mb-1" style="color: var(--gf-dark);">`;

js = js.replace(oldLog, newLog);

fs.writeFileSync('frontend/js/asistencia_live.js', js, 'utf8');

console.log('Log HTML arreglado.');
