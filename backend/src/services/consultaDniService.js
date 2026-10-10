// Consulta de DNI en RENIEC a través de Decolecta (opcional: DECOLECTA_TOKEN en el .env)
const { AppError } = require('../utils/errores');

async function consultar(numero) {
  if (!/^\d{8}$/.test(String(numero || ''))) throw new AppError('DNI inválido');
  const token = process.env.DECOLECTA_TOKEN;
  if (!token) throw new AppError('Consulta de DNI no configurada (DECOLECTA_TOKEN)', 503);
  let res;
  try {
    res = await fetch(`https://api.decolecta.com/v1/reniec/dni?numero=${numero}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(8000) // la inscripción no se queda colgada si RENIEC no responde
    });
  } catch (e) {
    if (e.name === 'TimeoutError') throw new AppError('El servicio de DNI no respondió a tiempo', 504);
    throw new AppError('No se pudo conectar con el servicio de DNI', 502);
  }
  if (!res.ok) throw new AppError('Error al consultar DNI', res.status >= 500 ? 502 : res.status);
  return await res.json();
}

module.exports = { consultar };
