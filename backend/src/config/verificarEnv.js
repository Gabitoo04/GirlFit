// =============================================
// GIRL FIT - Verificación de variables de entorno al arrancar
// =============================================
// Obligatorias: sin ellas el servidor no arranca (y dice exactamente qué falta).
// Opcionales: si faltan, se avisa qué función queda desactivada.
const OBLIGATORIAS = [
  { nombre: 'DB_HOST', ayuda: 'servidor MySQL (ej. localhost)' },
  { nombre: 'DB_USER', ayuda: 'usuario de MySQL' },
  { nombre: 'DB_NAME', ayuda: 'base de datos (ej. girlfit_db)' },
  { nombre: 'SESSION_SECRET', ayuda: 'clave aleatoria de al menos 16 caracteres', validar: (v) => v.length >= 16 }
];

const OPCIONALES = [
  { nombres: ['GMAIL_USER', 'GMAIL_APP_PASSWORD'], funcion: 'correos (bienvenida, recuperación de contraseña, alertas)' },
  { nombres: ['DECOLECTA_TOKEN'], funcion: 'autocompletar nombre por DNI en Inscripción' },
  { nombres: ['CULQI_PUBLIC_KEY', 'CULQI_SECRET_KEY'], funcion: 'cobros online con Culqi' }
];

function verificarEnv() {
  const faltan = OBLIGATORIAS.filter(v => {
    const valor = process.env[v.nombre];
    return valor === undefined || valor === '' || (v.validar && !v.validar(valor));
  });
  if (faltan.length > 0) {
    const detalle = faltan.map(v => `  - ${v.nombre}: ${v.ayuda}`).join('\n');
    throw new Error(`Configuración incompleta en backend/.env (ver backend/.env.example):\n${detalle}`);
  }

  const avisos = OPCIONALES
    .filter(o => o.nombres.some(n => !process.env[n]))
    .map(o => `  - Sin ${o.nombres.join(' / ')}: desactivado ${o.funcion}`);
  return avisos;
}

module.exports = { verificarEnv };
