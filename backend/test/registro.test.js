// Registro de errores en archivo (logs/errores-AAAA-MM-DD.log)
const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

let registro, dir;
before(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'girlfit-logs-'));
  process.env.LOG_DIR = dir;
  delete require.cache[require.resolve('../src/utils/registroErrores')];
  registro = require('../src/utils/registroErrores');
});

describe('Registro de errores', () => {
  it('escribe el error con fecha, ruta, mensaje y pila en el archivo del día', () => {
    registro.registrarError('GET /api/prueba', new Error('falla de prueba'));
    const [archivo] = fs.readdirSync(dir).filter(f => /^errores-\d{4}-\d{2}-\d{2}\.log$/.test(f));
    assert.ok(archivo, 'se creó el archivo del día');
    const texto = fs.readFileSync(path.join(dir, archivo), 'utf8');
    assert.match(texto, /GET \/api\/prueba -> Error: falla de prueba/);
    assert.match(texto, /at /, 'incluye la pila');
  });

  it('borra los archivos de más de 30 días y conserva los recientes', () => {
    fs.writeFileSync(path.join(dir, 'errores-2000-01-01.log'), 'viejo');
    assert.equal(registro.limpiarRegistrosAntiguos(), 1);
    assert.ok(!fs.existsSync(path.join(dir, 'errores-2000-01-01.log')));
    assert.ok(fs.readdirSync(dir).length >= 1, 'el archivo de hoy se conserva');
  });
});
