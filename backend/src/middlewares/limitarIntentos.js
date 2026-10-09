// =============================================
// GIRL FIT - Límite de intentos fallidos por IP (en memoria)
// =============================================
// Complementa el bloqueo por usuario del login: frena a quien prueba muchas cuentas
// o muchos códigos desde la misma IP. Solo cuentan las respuestas fallidas (status >= 400).

function limitarIntentos({ nombre, maxFallos, ventanaMs, mensaje }) {
  const registros = new Map(); // ip -> { fallos, desde }

  // Limpieza periódica para que el mapa no crezca indefinidamente
  setInterval(() => {
    const ahora = Date.now();
    for (const [ip, r] of registros) if (ahora - r.desde > ventanaMs) registros.delete(ip);
  }, ventanaMs).unref();

  return (req, res, next) => {
    const ip = req.ip || 'desconocida';
    const ahora = Date.now();
    let r = registros.get(ip);
    if (r && ahora - r.desde > ventanaMs) { registros.delete(ip); r = null; }

    if (r && r.fallos >= maxFallos) {
      const minutos = Math.ceil((ventanaMs - (ahora - r.desde)) / 60000);
      res.set('Retry-After', String(Math.ceil((ventanaMs - (ahora - r.desde)) / 1000)));
      console.warn(`[seguridad] ${nombre}: IP ${ip} bloqueada temporalmente (${r.fallos} intentos fallidos)`);
      return res.status(429).json({ error: `${mensaje} Intenta de nuevo en ${minutos} minuto(s).` });
    }

    res.on('finish', () => {
      if (res.statusCode >= 400 && res.statusCode !== 429) {
        const actual = registros.get(ip);
        if (actual && Date.now() - actual.desde <= ventanaMs) actual.fallos++;
        else registros.set(ip, { fallos: 1, desde: Date.now() });
      }
    });
    next();
  };
}

module.exports = { limitarIntentos };
