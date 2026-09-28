const fs = require('fs');
const glob = require('fs').readdirSync;
const path = require('path');

const viewsDir = 'frontend/views';
const files = glob(viewsDir).filter(f => f.endsWith('.html'));

const scriptToInject = `
  </div>
  <script>
    (function(){
      const sb = document.querySelector('.sidebar');
      const st = sessionStorage.getItem('sidebarScrollTop');
      if(sb && st) sb.scrollTop = parseInt(st, 10);
    })();
  </script>`;

let injectedCount = 0;
const v = Date.now();

files.forEach(file => {
    const filePath = path.join(viewsDir, file);
    let html = fs.readFileSync(filePath, 'utf8');
    
    // Si ya lo tiene, saltamos
    if (html.includes("sessionStorage.getItem('sidebarScrollTop')")) {
        html = html.replace(/<script>\s*\(function\(\)\{\s*const sb = document\.querySelector\('\.sidebar'\);\s*const st = sessionStorage\.getItem\('sidebarScrollTop'\);\s*if\(sb && st\) sb\.scrollTop = parseInt\(st, 10\);\s*\}\)\(\);\s*<\/script>/, '');
    }

    // Buscar "</div>\s*<div class="content" y reemplazar
    const regex = /(<\/div>\s*<div class="content)/;
    if (regex.test(html)) {
        html = html.replace(regex, scriptToInject + '\n  <div class="content');
        
        // Cache bust
        html = html.replace(/\/js\/common\.js(\?v=\d+)?/g, `/js/common.js?v=${v}`);
        
        fs.writeFileSync(filePath, html, 'utf8');
        injectedCount++;
    }
});

console.log('Injected scroll restorer in ' + injectedCount + ' HTML files.');
