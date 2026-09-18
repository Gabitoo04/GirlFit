const fs = require('fs');

let html = fs.readFileSync('frontend/views/dashboard.html', 'utf8');

// Replace standard card definitions to make them clickable with a slight scale hover effect
html = html.replace('<div class="card-box bg-color-1 mb-3">', '<div class="card-box bg-color-1 mb-3" onclick="window.location.href=\'usuarios.html\'" style="cursor:pointer; transition: transform 0.2s;" onmouseover="this.style.transform=\'scale(1.05)\'" onmouseout="this.style.transform=\'scale(1)\'">');
html = html.replace('<div class="card-box bg-color-2 mb-3">', '<div class="card-box bg-color-2 mb-3" onclick="window.location.href=\'pagos.html\'" style="cursor:pointer; transition: transform 0.2s;" onmouseover="this.style.transform=\'scale(1.05)\'" onmouseout="this.style.transform=\'scale(1)\'">');
html = html.replace('<div class="card-box bg-color-3 mb-3">', '<div class="card-box bg-color-3 mb-3" onclick="window.location.href=\'perfiles.html\'" style="cursor:pointer; transition: transform 0.2s;" onmouseover="this.style.transform=\'scale(1.05)\'" onmouseout="this.style.transform=\'scale(1)\'">');
html = html.replace('<div class="card-box bg-color-4 mb-3">', '<div class="card-box bg-color-4 mb-3" onclick="window.location.href=\'productos.html\'" style="cursor:pointer; transition: transform 0.2s;" onmouseover="this.style.transform=\'scale(1.05)\'" onmouseout="this.style.transform=\'scale(1)\'">');

fs.writeFileSync('frontend/views/dashboard.html', html, 'utf8');
console.log('Tarjetas del dashboard son ahora clickeables!');

