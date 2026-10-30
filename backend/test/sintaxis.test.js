// Todos los archivos del servidor se pueden leer (sintaxis válida). Las demás pruebas levantan la app sin pasar
// por server.js ni por tools/: un error ahí impedía arrancar el GIRL FIT del escritorio y ninguna prueba lo notaba.
const { it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

function archivos(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const ruta = path.join(dir, e.name);
    return e.isDirectory() ? archivos(ruta) : e.name.endsWith('.js') ? [ruta] : [];
  });
}

it('server.js, src/ y tools/ no tienen errores de sintaxis', () => {
  const lista = [...archivos(path.join(__dirname, '../src')), ...archivos(path.join(__dirname, '../tools'))];
  assert.ok(lista.some(f => f.endsWith(path.join('src', 'server.js'))));
  const fallas = [];
  for (const f of lista) {
    try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); }
    catch (e) { fallas.push(`${path.relative(path.join(__dirname, '..'), f)}: ${String(e.stderr).split('\n').find(l => /Error/.test(l))}`); }
  }
  assert.deepEqual(fallas, []);
});
