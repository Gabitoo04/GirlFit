// =============================================
// GIRL FIT - Página web en tiempo real
// =============================================
// Cuando el personal guarda algo que la web muestra (planes, productos, sedes, carrusel...), el servidor
// avisa por WebSocket a todas las páginas web abiertas qué áreas cambiaron; cada página vuelve a pedir y
// dibujar solo esas secciones, sin recargar. Canal público "/web": solo envía nombres de áreas, nunca datos.

// Qué áreas de la web cambian según la API que se modificó (POST, PUT o DELETE con éxito)
const AREAS = [
  [/^\/api\/catalogo/, ['planes', 'portada']],                         // planes y sus ofertas (carrusel automático)
  [/^\/api\/(productos|ventas|pagos)/, ['productos', 'portada']],     // precios, ofertas y stock (una venta o anulación lo cambia)
  [/^\/api\/publico\/pedido/, ['productos']],                          // compra en la tienda web: baja el stock
  [/^\/api\/sedes/, ['sedes', 'entrenadoras', 'espacios']],           // las entrenadoras y espacios muestran su sede
  [/^\/api\/entrenadoras/, ['entrenadoras']],
  [/^\/api\/espacios/, ['espacios', 'portada']],                       // la portada usa sus fotos si no hay carrusel
  [/^\/api\/carrusel/, ['portada']],
  [/^\/api\/(config_web|logos|videos_inicio)/, ['contacto', 'portada']],
  [/^\/api\/empresa/, ['legal']]
];

let canal = null;
let pendientes = new Set();
let temporizador = null;

function iniciarSocketWeb(io) {
  canal = io.of('/web'); // solo escucha: la página no envía nada
}

// Junta los avisos de un mismo momento (guardar un plan puede tocar varias tablas) y los manda juntos
function avisarWeb(areas) {
  if (!canal || !areas.length) return;
  areas.forEach(a => pendientes.add(a));
  clearTimeout(temporizador);
  temporizador = setTimeout(() => {
    canal.emit('actualizado', { areas: [...pendientes] });
    pendientes = new Set();
  }, 200);
}

// Middleware: después de cada cambio exitoso en una API que afecta a la web, avisa
function avisarCambiosWeb(req, res, next) {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  const regla = AREAS.find(([ruta]) => ruta.test(req.path));
  if (regla) res.on('finish', () => { if (res.statusCode < 400) avisarWeb(regla[1]); });
  next();
}

module.exports = { iniciarSocketWeb, avisarWeb, avisarCambiosWeb };
