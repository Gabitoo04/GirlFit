const fs = require('fs');
const path = require('path');

let server = fs.readFileSync('backend/server.js', 'utf8');

const codeToInsert = `
// =============================================
// API: CONFIGURACION WEB Y LOGOS
// =============================================
const configWebPath = path.join(__dirname, 'src/config/config_web.json');
const logosDir = path.join(__dirname, '../frontend/img/logos');
if (!fs.existsSync(logosDir)) fs.mkdirSync(logosDir, { recursive: true });

app.get('/api/config_web', (req, res) => {
  if (fs.existsSync(configWebPath)) {
    res.json(JSON.parse(fs.readFileSync(configWebPath, 'utf8')));
  } else {
    res.json({});
  }
});

app.post('/api/config_web', (req, res) => {
  try {
    const { whatsapp, instagram, tiktok, facebook } = req.body;
    let config = {};
    if (fs.existsSync(configWebPath)) config = JSON.parse(fs.readFileSync(configWebPath, 'utf8'));
    
    config.whatsapp = whatsapp || '';
    config.instagram = instagram || '';
    config.tiktok = tiktok || '';
    config.facebook = facebook || '';
    
    fs.writeFileSync(configWebPath, JSON.stringify(config, null, 2));
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Error guardando config web' });
  }
});

app.get('/api/logos', (req, res) => {
  try {
    const files = fs.readdirSync(logosDir).filter(f => f.match(/\.(png|jpe?g|gif)$/i));
    res.json(files);
  } catch (err) {
    res.status(500).json({ error: 'Error leyendo logos' });
  }
});

app.post('/api/logos/upload', (req, res) => {
  try {
    const { base64 } = req.body;
    if (!base64) return res.status(400).json({ error: 'No image provided' });
    
    const matches = base64.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
    if (!matches || matches.length !== 3) return res.status(400).json({ error: 'Formato invalido' });
    
    let ext = 'png';
    if (matches[1].includes('jpeg') || matches[1].includes('jpg')) ext = 'jpg';
    
    const buffer = Buffer.from(matches[2], 'base64');
    const filename = 'logo_' + Date.now() + '.' + ext;
    fs.writeFileSync(path.join(logosDir, filename), buffer);
    
    res.json({ success: true, filename });
  } catch (err) {
    res.status(500).json({ error: 'Error subiendo logo' });
  }
});

app.post('/api/logos/set_active', (req, res) => {
  try {
    const { filename } = req.body;
    const sourcePath = path.join(logosDir, filename);
    if (!fs.existsSync(sourcePath)) return res.status(404).json({ error: 'Logo no existe' });
    
    // Sobrescribir logos activos
    fs.copyFileSync(sourcePath, path.join(__dirname, '../frontend/img/logo.png'));
    if (fs.existsSync(path.join(__dirname, '../paginaweb/assets'))) {
      fs.copyFileSync(sourcePath, path.join(__dirname, '../paginaweb/assets/logo.png'));
    }
    
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Error activando logo' });
  }
});
`;

if (!server.includes('/api/config_web')) {
  server = server.replace('// INICIAR SERVIDOR', codeToInsert + '\n\n// INICIAR SERVIDOR');
  fs.writeFileSync('backend/server.js', server, 'utf8');
  console.log('Nuevos endpoints de config_web y logos añadidos al backend.');
} else {
  console.log('Endpoints ya existian.');
}

