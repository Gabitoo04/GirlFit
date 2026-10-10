// =============================================
// GIRL FIT - Registro de errores en archivo
// =============================================
// Los errores inesperados se escriben en la consola y en logs/errores-AAAA-MM-DD.log (uno por día),
// para poder revisarlos aunque se haya cerrado la consola. Carpeta configurable con LOG_DIR.
// Nunca guarda contraseñas ni el cuerpo de las peticiones: solo ruta, mensaje y pila.
const fs = require('fs');
const path = require('path');

const DIRECTORIO = path.resolve(process.env.LOG_DIR || path.join(__dirname, '../../../logs'));
const DIAS_CONSERVAR = parseInt(process.env.LOG_DIAS, 10) || 30;

const dos = (n) => String(n).padStart(2, '0');
function fecha(d = new Date()) { return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`; }
function hora(d = new Date()) { return `${dos(d.getHours())}:${dos(d.getMinutes())}:${dos(d.getSeconds())}`; }

// contexto: texto corto (p. ej. "GET /api/pagos" o "proceso"); error: Error o texto
function registrarError(contexto, error) {
  const mensaje = error && (error.parent?.sqlMessage || error.message) || String(error);
  const pila = (error && error.stack ? error.stack.split('\n').slice(1, 6).join('\n') : '');
  const linea = `[${fecha()} ${hora()}] ${contexto} -> ${error && error.name ? error.name + ': ' : ''}${mensaje}${pila ? '\n' + pila : ''}\n`;
  console.error('[ERROR] ' + linea.trim());
  try {
    fs.mkdirSync(DIRECTORIO, { recursive: true });
    fs.appendFileSync(path.join(DIRECTORIO, `errores-${fecha()}.log`), linea);
  } catch (e) { /* sin disco disponible: queda solo en la consola */ }
}

// Borra los archivos de más de DIAS_CONSERVAR días (lo llama la tarea programada)
function limpiarRegistrosAntiguos() {
  try {
    const limite = fecha(new Date(Date.now() - DIAS_CONSERVAR * 24 * 3600 * 1000));
    let borrados = 0;
    for (const f of fs.readdirSync(DIRECTORIO)) {
      const m = f.match(/^errores-(\d{4}-\d{2}-\d{2})\.log$/);
      if (m && m[1] < limite) { fs.unlinkSync(path.join(DIRECTORIO, f)); borrados++; }
    }
    return borrados;
  } catch (e) { return 0; }
}

module.exports = { registrarError, limpiarRegistrosAntiguos, DIRECTORIO };
