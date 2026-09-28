const fs = require('fs');

let js = fs.readFileSync('frontend/js/common.js', 'utf8');

const regex = /\(function\(\) \{\s*const sidebar = document\.querySelector\('\.sidebar'\);\s*if \(sidebar\) \{[\s\S]*?\}\s*\}\)\(\);/;

const newCode = `(function() {
  const sidebar = document.querySelector('.sidebar');
  if (sidebar) {
    let scrollTimeout;
    sidebar.addEventListener('scroll', () => {
      clearTimeout(scrollTimeout);
      scrollTimeout = setTimeout(() => {
        sessionStorage.setItem('sidebarScrollTop', sidebar.scrollTop);
      }, 50);
    }, { passive: true });
    
    window.addEventListener('beforeunload', () => {
      sessionStorage.setItem('sidebarScrollTop', sidebar.scrollTop);
    });
  }
})();`;

js = js.replace(regex, newCode);

fs.writeFileSync('frontend/js/common.js', js, 'utf8');

console.log('Block replaced successfully.');
