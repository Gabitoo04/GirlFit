// =============================================
// GIRL FIT - Página web en tiempo real
// =============================================
// Cuando el personal guarda algo que la web muestra (planes, productos, sedes, carrusel...), el servidor
// avisa por WebSocket a todas las páginas web abiertas qué áreas cambiaron; cada página vuelve a pedir y
// dibujar solo esas secciones, sin recargar. Canal público "/web": solo envía nombres de áreas, nunca datos.

// Qué áreas de la web cambian según la API que se modificó (POST, PUT o DELETE con éxito)
const AREAS = [
  [/^\/api\/catalogo/, ['planes', 'portada']],                         // planes y sus ofertas (carrusel automático)
  [/^\/api\/(productos|ventas|pagos|combos)/, ['productos', 'portada']],     // precios, ofertas y stock (una venta o anulación lo cambia)
  [/^\/api\/comunidad/, ['comunidad', 'cuentas']],                   // retos, premios canjeados y días de regalo (app y panel)
  [/^\/api\/publico\/pedido/, ['productos', 'pedidos']],               // compra en la tienda web: baja el stock y aparece en Delivery al instante
  [/^\/api\/publico\/mi-cuenta\/tienda\/pedido/, ['productos', 'cuentas', 'pedidos']], // compra en la tienda de la app
  [/^\/api\/sedes/, ['sedes', 'entrenadoras', 'espacios']],           // las entrenadoras y espacios muestran su sede
  [/^\/api\/entrenadoras/, ['entrenadoras']],
  [/^\/api\/espacios/, ['espacios', 'portada']],                       // la portada usa sus fotos si no hay carrusel
  [/^\/api\/carrusel/, ['portada']],
  [/^\/api\/(config_web|logos|videos_inicio)/, ['contacto', 'portada', 'logo']],
  [/^\/api\/empresa/, ['legal', 'marca']],                            // marca: nombre del gimnasio en textos y títulos
  [/^\/api\/aforo/, ['aforo']],
  [/^\/api\/(publico\/)?reclamaciones/, ['reclamaciones']],             // hoja nueva desde la web o respondida: el Libro se actualiza solo
  [/^\/api\/caja/, ['caja']],                                          // salidas de efectivo y cierres (Caja y Auditoría)
  // "Mi cuenta" de las clientas y apoderados: rutina asignada, pagos, renovaciones, congelamientos y asistencias.
  // Solo viaja el nombre del área: cada página abierta vuelve a pedir SU resumen con su propia sesión.
  [/^\/api\/(rutinas|pagos|membresias|clientes|inscripcion|asistencias|ventas)/, ['cuentas']], // ventas: seguimiento del pedido
  [/^\/api\/publico\/webhooks/, ['pedidos']],                         // pago en línea confirmado por la pasarela: el pedido pasa a pagado en Delivery
  [/^\/api\/publico\/(inscripcion|renovacion|pedido|webhooks|mi-cuenta\/renovar)/, ['cuentas']]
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
  // Todas las reglas que coinciden (un pago cambia el stock de la tienda y también "Mi cuenta")
  const areas = [...new Set(AREAS.filter(([ruta]) => ruta.test(req.path)).flatMap(([, a]) => a))];
  if (areas.length) res.on('finish', () => { if (res.statusCode < 400) avisarWeb(areas); });
  next();
}

module.exports = { iniciarSocketWeb, avisarWeb, avisarCambiosWeb };
