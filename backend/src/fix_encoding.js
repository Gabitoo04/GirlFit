const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');

// Tabla de mojibake -> caracter correcto (usando Unicode escapes para evitar problemas de encoding del propio script)
const replacements = [
  // Minúsculas con acento
  ['Ã\xA1', '\xE1'],  // á
  ['Ã\xA9', '\xE9'],  // é
  ['Ã\xAD', '\xED'],  // í
  ['Ã\xB3', '\xF3'],  // ó
  ['Ã\xBA', '\xFA'],  // ú
  ['Ã\xB1', '\xF1'],  // ñ
  ['Ã\xBC', '\xFC'],  // ü
  ['Ã\xA7', '\xE7'],  // ç
  ['Ã\xB6', '\xF6'],  // ö
  ['Ã\xA4', '\xE4'],  // ä
  ['Ã\xAB', '\xEB'],  // ë
  ['Ã\xAF', '\xEF'],  // ï
  // Mayúsculas con acento
  ['Ã\x81', '\xC1'],  // Á
  ['Ã\x89', '\xC9'],  // É
  ['Ã\x8D', '\xCD'],  // Í
  ['Ã\x93', '\xD3'],  // Ó
  ['Ã\x9A', '\xDA'],  // Ú
  ['Ã\x91', '\xD1'],  // Ñ
  ['Ã\x9C', '\xDC'],  // Ü
  // Puntuación
  ['\xC2\xBF', '\xBF'],  // ¿
  ['\xC2\xA1', '\xA1'],  // ¡
  ['\xC2\xB0', '\xB0'],  // °
  ['\xC2\xBA', '\xBA'],  // º
  ['\xC2\xAA', '\xAA'],  // ª
  // Comillas tipográficas
  ['\xE2\x80\x99', "'"],  // '
  ['\xE2\x80\x98', "'"],  // '
  ['\xE2\x80\x9C', '"'],  // "
  ['\xE2\x80\x9D', '"'],  // "
  ['\xE2\x80\x94', '-'],  // —
  ['\xE2\x80\x93', '-'],  // –
  // Casos residuales de doble corrupción
  ['Ç\u009F', '\xF3'],   // ó parcial
];

// Convertir las claves y valores a strings correctos
const table = replacements.map(([bad, good]) => [bad, good]);

const fileTargets = [
  path.join(ROOT, 'backend', 'server.js'),
  path.join(ROOT, 'backend', 'src', 'config', 'db.js'),
  ...fs.readdirSync(path.join(ROOT, 'frontend', 'js'))
    .filter(f => f.endsWith('.js'))
    .map(f => path.join(ROOT, 'frontend', 'js', f)),
  ...fs.readdirSync(path.join(ROOT, 'frontend', 'views'))
    .filter(f => f.endsWith('.html'))
    .map(f => path.join(ROOT, 'frontend', 'views', f)),
  ...fs.readdirSync(path.join(ROOT, 'frontend', 'css'))
    .filter(f => f.endsWith('.css'))
    .map(f => path.join(ROOT, 'frontend', 'css', f)),
];

let fixedCount = 0;
let cleanCount = 0;

for (const filePath of fileTargets) {
  if (!fs.existsSync(filePath)) continue;

  // Leer como latin1 (1:1 bytes) y convertir a Buffer para luego interpretar como UTF-8
  const rawBytes = fs.readFileSync(filePath); // Buffer crudo
  const rawStr = rawBytes.toString('latin1');  // Interpreta como latin1
  
  // Aplicar la tabla de reemplazos sobre el string latin1
  let fixed = rawStr;
  for (const [bad, good] of table) {
    fixed = fixed.split(bad).join(good);
  }
  // Limpiar cualquier ǟ residual
  fixed = fixed.replace(/ǟ[\s\S]?/g, '\xF3');  // ó

  const relPath = path.relative(ROOT, filePath);
  if (fixed !== rawStr) {
    // Guardar como UTF-8
    fs.writeFileSync(filePath, Buffer.from(fixed, 'latin1'), 'binary');
    // Ahora releer y verificar que es UTF-8 válido
    try {
      const verify = fs.readFileSync(filePath, 'utf8');
      console.log(`  FIXED: ${relPath}`);
      fixedCount++;
    } catch(e) {
      // Si falla utf8, guardar el original sin tocar
      fs.writeFileSync(filePath, rawBytes);
      console.log(`  SKIP (utf8 error): ${relPath}`);
    }
  } else {
    cleanCount++;
  }
}

console.log(`\n=== RESULTADO ===`);
console.log(`  Archivos corregidos: ${fixedCount}`);
console.log(`  Archivos ya limpios: ${cleanCount}`);

