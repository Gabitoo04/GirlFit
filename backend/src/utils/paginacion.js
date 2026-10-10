// =============================================
// GIRL FIT - Paginación de listados (?pagina=1&por_pagina=25&q=texto)
// =============================================
// Sin "pagina" en la consulta, los listados devuelven todo (lo usan los selectores de otras pantallas).
const POR_PAGINA = 25;
const MAXIMO = 100;

// Devuelve null si no se pidió paginar
function leerPaginacion(query = {}) {
  if (query.pagina === undefined) return null;
  const pagina = Math.max(1, parseInt(query.pagina, 10) || 1);
  const porPagina = Math.min(MAXIMO, Math.max(1, parseInt(query.por_pagina, 10) || POR_PAGINA));
  const q = String(query.q || '').trim().slice(0, 100);
  return { pagina, porPagina, offset: (pagina - 1) * porPagina, q, like: `%${q}%` };
}

function respuesta(filas, total, p) {
  return { filas, total, pagina: p.pagina, por_pagina: p.porPagina, paginas: Math.max(1, Math.ceil(total / p.porPagina)) };
}

module.exports = { leerPaginacion, respuesta };
