const fs = require('fs');
const path = require('path');

// 1. Fix CSS for Dark Mode to use html.dark-theme instead of body.dark-theme
const cssPath = 'frontend/css/style-dashboard.css';
let css = fs.readFileSync(cssPath, 'utf8');
css = css.replace(/body\.dark-theme/g, '.dark-theme'); 
fs.writeFileSync(cssPath, css, 'utf8');

// 2. Fix the scroll jumping flicker by injecting a synchronous script right after the sidebar in all HTMLs
const viewsDir = 'frontend/views';
const files = fs.readdirSync(viewsDir).filter(f => f.endsWith('.html'));

const scrollScript = `
    <!-- Anti-Flicker Script for Sidebar -->
    <script>
      (function(){
        const savedScroll = sessionStorage.getItem('sidebarScrollTop');
        const sidebar = document.querySelector('.sidebar');
        if (sidebar && savedScroll) {
          sidebar.scrollTop = parseInt(savedScroll, 10);
        }
      })();
    </script>
`;

files.forEach(file => {
    const filePath = path.join(viewsDir, file);
    let html = fs.readFileSync(filePath, 'utf8');
    
    // Remove the script if it already exists to avoid duplicates
    const regexRemove = /<!-- Anti-Flicker Script for Sidebar -->[\s\S]*?<\/script>/;
    if(regexRemove.test(html)) {
        html = html.replace(regexRemove, '');
    }
    
    // Find the end of the sidebar div
    // We can just inject it right after the closing tag of the sidebar.
    // The sidebar ends right before <!-- Contenido 
    const injectRegex = /(<\/div>\s*<!-- Contenido)/;
    if(injectRegex.test(html)) {
        html = html.replace(injectRegex, `</div>\n${scrollScript}\n    <!-- Contenido`);
    } else {
        // Fallback for files that don't have exactly "<!-- Contenido"
        // Try finding '<div class="content'
        const fallbackRegex = /(<div class="content[^>]*>)/;
        if(fallbackRegex.test(html)) {
            html = html.replace(fallbackRegex, `${scrollScript}\n  $1`);
        }
    }
    
    fs.writeFileSync(filePath, html, 'utf8');
});

console.log('Flicker fixes aplicados.');

