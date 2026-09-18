const fs = require('fs');

let server = fs.readFileSync('backend/server.js', 'utf8');

const deleteEndpoint = `
app.delete('/api/logos/:filename', (req, res) => {
  try {
    const { filename } = req.params;
    const sourcePath = path.join(logosDir, filename);
    if (!fs.existsSync(sourcePath)) return res.status(404).json({ error: 'Logo no existe' });
    
    fs.unlinkSync(sourcePath);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Error eliminando logo' });
  }
});
`;

if (!server.includes("app.delete('/api/logos/:filename'")) {
    server = server.replace(
        "app.post('/api/logos/set_active', (req, res) => {",
        deleteEndpoint + "\napp.post('/api/logos/set_active', (req, res) => {"
    );
    fs.writeFileSync('backend/server.js', server, 'utf8');
    console.log('Añadido endpoint DELETE a server.js');
}

let js = fs.readFileSync('frontend/js/gestion_tienda.js', 'utf8');

const newRender = `        container.innerHTML = files.map(f => \`
            <div class="card bg-dark border-secondary p-2 text-center" style="width: 150px; position: relative;">
                <button type="button" class="btn btn-sm btn-danger position-absolute top-0 end-0 m-1" onclick="eliminarLogo('\${f}')" style="z-index: 10;"><i class="fas fa-trash"></i></button>
                <img src="/img/logos/\${f}" class="img-fluid rounded mb-2" style="max-height: 80px; object-fit: contain;">
                <button type="button" class="btn btn-sm btn-outline-primary w-100 mt-auto" onclick="seleccionarLogo('\${f}')">Usar como activo</button>
            </div>
        \`).join('');`;

const deleteFunc = `
async function eliminarLogo(filename) {
    if (!confirm('¿Estás seguro de que quieres eliminar este logo de la galería?')) return;
    try {
        const res = await fetch('/api/logos/' + filename, { method: 'DELETE' });
        const data = await res.json();
        if (data.success) {
            showToast('Logo eliminado de la galería', 'success');
            cargarGaleria();
        } else {
            showToast(data.error || 'Error', 'error');
        }
    } catch (e) {
        showToast('Error de conexión', 'error');
    }
}
`;

if (!js.includes('eliminarLogo(')) {
    js = js.replace(/container\.innerHTML = files\.map[\s\S]*?join\(''\);/, newRender);
    js = js.replace('async function seleccionarLogo', deleteFunc + '\nasync function seleccionarLogo');
    fs.writeFileSync('frontend/js/gestion_tienda.js', js, 'utf8');
    console.log('Añadida la lógica de eliminar en gestion_tienda.js');
}

