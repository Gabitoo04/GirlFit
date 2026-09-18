const fs = require('fs');
const cp = require('child_process');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');

function getGitFile(gitPath) {
  try {
    return cp.execSync(`git show HEAD:${gitPath}`).toString('utf8');
  } catch (e) {
    return null;
  }
}

// 1. Restaurar y parchear server.js
let serverJs = getGitFile('server.js');
if (serverJs) {
  // Aplicar fixes de paths del agente anterior
  serverJs = serverJs.replace(/express\.static\(path\.join\(__dirname, 'vistas'\)\)/g, "express.static(path.join(__dirname, '../frontend/views'))");
  serverJs = serverJs.replace(/express\.static\(path\.join\(__dirname, 'public'\)\)/g, "express.static(path.join(__dirname, '../frontend'))");
  serverJs = serverJs.replace(/\/estilos/g, '/css');
  serverJs = serverJs.replace(/\/scripts/g, '/js');
  serverJs = serverJs.replace(/\/imagenes/g, '/img');
  
  // Arreglar rutas estáticas principales
  serverJs = serverJs.replace(
    "app.use('/css', express.static(path.join(__dirname, 'estilos')));",
    "app.use('/css', express.static(path.join(__dirname, '../frontend/css')));"
  );
  serverJs = serverJs.replace(
    "app.use('/js', express.static(path.join(__dirname, 'scripts')));",
    "app.use('/js', express.static(path.join(__dirname, '../frontend/js')));"
  );
  serverJs = serverJs.replace(
    "app.use('/img', express.static(path.join(__dirname, 'imagenes')));",
    "app.use('/img', express.static(path.join(__dirname, '../frontend/img')));"
  );
  serverJs = serverJs.replace(
    "app.use('/paginaweb', express.static(path.join(__dirname, 'paginaweb')));",
    "app.use('/paginaweb', express.static(path.join(__dirname, '../paginaweb')));"
  );
  
  // Parches específicos
  serverJs = serverJs.replace("require('./db')", "require('./src/config/db')");
  serverJs = serverJs.replace("require('dotenv').config()", "require('dotenv').config({ path: require('path').join(__dirname, '.env') })");
  serverJs = serverJs.replace(
    "path.join(__dirname, 'data', 'config_web.json')",
    "path.join(__dirname, 'src/config', 'config_web.json')"
  );
  serverJs = serverJs.replace(
    "path.join(__dirname, 'imagenes', 'logo.png')",
    "path.join(__dirname, '../frontend/img', 'logo.png')"
  );
  serverJs = serverJs.replace(
    "path.join(__dirname, 'paginaweb', 'assets', 'logo.png')",
    "path.join(__dirname, '../paginaweb', 'assets', 'logo.png')"
  );
  // Fix syntax error en login redirect
  serverJs = serverJs.replace(
    "res.sendFile(path.join(__dirname, 'vistas/login.html'));\\n",
    "res.sendFile(path.join(__dirname, '../frontend/views/login.html'));\n"
  );
  serverJs = serverJs.replace(
    "res.sendFile(path.join(__dirname, 'vistas/login.html'));\n",
    "res.sendFile(path.join(__dirname, '../frontend/views/login.html'));\n"
  );

  // Emojis de consola seguros (para terminales windows)
  serverJs = serverJs.replace("console.log('💪 ¡Servidor de GIRL FIT encendido!');", "console.log('[ GIRLFIT ] Servidor encendido correctamente!');");
  serverJs = serverJs.replace("console.log(`🌐 Ingresa a: http://localhost:${PORT}`);", "console.log(`[ SERVER  ] http://localhost:${PORT}`);");
  serverJs = serverJs.replace("console.log('📧 Correo configurado:', process.env.GMAIL_USER || '⚠️  NO CONFIGURADO (edita .env)');", "console.log('[ CORREO  ] ' + (process.env.GMAIL_USER || 'NO CONFIGURADO - edita backend/.env'));");
  
  fs.writeFileSync(path.join(ROOT, 'backend/server.js'), serverJs, 'utf8');
  console.log('✅ Restored backend/server.js from Git + Applied Paths');
}

// 2. db.js
let dbJs = getGitFile('db.js');
if (dbJs) {
  fs.writeFileSync(path.join(ROOT, 'backend/src/config/db.js'), dbJs, 'utf8');
  console.log('✅ Restored backend/src/config/db.js from Git');
}

// 3. Frontend Views (HTML) - EXCEPTO rutinas.html
const allGitFiles = cp.execSync('git ls-tree -r HEAD --name-only').toString().trim().split('\n');
const vistas = allGitFiles.filter(f => f.startsWith('vistas/') && f.endsWith('.html'));

for (const v of vistas) {
  if (!v || v.includes('rutinas.html')) continue;
  let html = getGitFile(v);
  if (!html) continue;
  
  html = html.replace(/href="estilos\//g, 'href="/css/');
  html = html.replace(/href="\.\.\/estilos\//g, 'href="/css/');
  html = html.replace(/src="scripts\//g, 'src="/js/');
  html = html.replace(/src="\.\.\/scripts\//g, 'src="/js/');
  html = html.replace(/src="imagenes\//g, 'src="/img/');
  html = html.replace(/src="\.\.\/imagenes\//g, 'src="/img/');
  html = html.replace(/href="imagenes\/favicon\.png"/g, 'href="/img/favicon.png"');
  
  const dest = path.join(ROOT, 'frontend/views', path.basename(v));
  fs.writeFileSync(dest, html, 'utf8');
  console.log(`✅ Restored HTML: ${path.basename(v)}`);
}

// 4. Frontend JS
const scripts = allGitFiles.filter(f => f.startsWith('scripts/') && f.endsWith('.js'));
for (const s of scripts) {
  if (!s) continue;
  let js = getGitFile(s);
  if (!js) continue;
  
  js = js.replace(/fetch\('data\//g, "fetch('/js/data/");
  js = js.replace(/\/imagenes\//g, '/img/');
  js = js.replace(/\.\.\/imagenes\//g, '/img/');
  
  if (s.includes('rutinas.js')) continue;

  const destPath = s.includes('data/') 
    ? path.join(ROOT, 'frontend/js/data', path.basename(s)) 
    : path.join(ROOT, 'frontend/js', path.basename(s));
    
  if (!fs.existsSync(path.dirname(destPath))) fs.mkdirSync(path.dirname(destPath), {recursive: true});
  
  fs.writeFileSync(destPath, js, 'utf8');
  console.log(`✅ Restored JS: ${path.basename(s)}`);
}

// 5. Arreglar rutinas.html
const rutinasHtmlPath = path.join(ROOT, 'frontend/views/rutinas.html');
if (fs.existsSync(rutinasHtmlPath)) {
  let rHtml = fs.readFileSync(rutinasHtmlPath, 'utf8');
  rHtml = rHtml.replace(/Gestin/g, 'Gestión')
               .replace(/Das/g, 'Días')
               .replace(/Mircoles/g, 'Miércoles')
               .replace(/Sbado/g, 'Sábado')
               .replace(/Glteo/g, 'Glúteo')
               .replace(/Bceps/g, 'Bíceps')
               .replace(/Trceps/g, 'Tríceps')
               .replace(/Cientficas/g, 'Científicas')
               .replace(/Gestin/g, 'Gestión')
               .replace(/Das/g, 'Días')
               .replace(/Mircoles/g, 'Miércoles')
               .replace(/Sbado/g, 'Sábado')
               .replace(/Glteo/g, 'Glúteo')
               .replace(/Bceps/g, 'Bíceps')
               .replace(/Trceps/g, 'Tríceps')
               .replace(/Cientficas/g, 'Científicas');
  fs.writeFileSync(rutinasHtmlPath, rHtml, 'utf8');
  console.log('✅ Fixed rutinas.html');
}

// 6. Arreglar rutinas.js (current file)
const rutinasJsPath = path.join(ROOT, 'frontend/js/rutinas.js');
if (fs.existsSync(rutinasJsPath)) {
  let rJs = fs.readFileSync(rutinasJsPath, 'utf8');
  rJs = rJs.replace(/Ã¡/g, 'á')
           .replace(/Ã©/g, 'é')
           .replace(/Ã\xAD/g, 'í')
           .replace(/Ã³/g, 'ó')
           .replace(/Ãº/g, 'ú')
           .replace(/Ã±/g, 'ñ');
  fs.writeFileSync(rutinasJsPath, rJs, 'utf8');
  console.log('✅ Fixed frontend/js/rutinas.js');
}

console.log('🎉 Done! All texts should be pristine UTF-8 now.');

