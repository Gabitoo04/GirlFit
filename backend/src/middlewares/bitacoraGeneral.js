// =============================================
// GIRL FIT - Registro general de la bitácora (pedido de la dueña, 17/11/2026: "de todo lo que se hace en el sistema")
// =============================================
// Cada petición que cambia algo (POST, PUT, PATCH, DELETE) y termina bien queda en la bitácora. Si el módulo ya anotó
// su propio registro (con el detalle "antes / después"), no se repite; si no, se anota aquí uno general con quién,
// qué módulo y qué hizo. Vale para el personal, las clientas (Mi cuenta / app), los repartidores y los visitantes.
// No guarda el cuerpo de la petición (contraseñas, fotos): solo qué se hizo y dónde.
const bitacora = require('../services/bitacoraService');

// Lo muy repetitivo o que no cambia nada: no se anota
const EXCLUIDAS = [
  /^\/api\/facial\/analizar/, /cotizar$/, /\/revisar$/, /\/pasarela\/tokenizar/, /^\/api\/notificaciones/,
  /^\/api\/login$/, /^\/api\/logout$/, // el ingreso y la salida ya se anotan (LOGIN / LOGOUT)
  /^\/api\/publico\/correo\/(codigo|verificar)$/
];
const VERBO = { POST: 'Registró', PUT: 'Modificó', PATCH: 'Modificó', DELETE: 'Eliminó' };
const MODULO = {
  config_web: 'gestion_tienda', logos: 'gestion_tienda', aforo: 'gestion_tienda', videos_inicio: 'gestion_tienda',
  empresa: 'configuracion', equipos: 'configuracion', facturacion: 'configuracion', seguridad: 'configuracion',
  personal: 'usuarios', 'mi-perfil': 'usuarios', bitacora: 'auditoria'
};

// Frases claras para lo más común de la web, la app y el portal del repartidor (el resto usa la ruta)
const FRASES = [
  [/^\/api\/publico\/mi-cuenta\/ingresar$/, 'Entró a Mi cuenta'], [/^\/api\/publico\/mi-cuenta\/salir$/, 'Salió de Mi cuenta'],
  [/^\/api\/publico\/mi-cuenta\/(codigo|clave)$/, 'Pidió o cambió su clave de Mi cuenta'],
  [/^\/api\/publico\/mi-cuenta\/entrenamientos\/deshacer$/, 'Deshizo el entrenamiento de hoy'], [/^\/api\/publico\/mi-cuenta\/entrenamientos$/, 'Marcó su entrenamiento de hoy'],
  [/^\/api\/publico\/mi-cuenta\/reservas\/\d+\/cancelar$/, 'Canceló su reserva de clase'], [/^\/api\/publico\/mi-cuenta\/reservas$/, 'Reservó una clase'],
  [/^\/api\/publico\/mi-cuenta\/pedidos\/\d+\/cancelar$/, 'Canceló su pedido de la tienda'],
  [/^\/api\/publico\/mi-cuenta\/rutinas-propias/, 'Guardó o cambió su rutina propia'],
  [/^\/api\/publico\/mi-cuenta\/fotos-progreso/, 'Subió o quitó una foto de progreso'],
  [/^\/api\/publico\/mi-cuenta\/pagos\/\d+\/comprobante-yape$/, 'Subió su comprobante de Yape'],
  [/^\/api\/publico\/mi-cuenta\/tienda\/pedido$/, 'Hizo un pedido desde la app'],
  [/^\/api\/publico\/pedido$/, 'Hizo un pedido en la tienda web'], [/^\/api\/publico\/inscripcion$/, 'Se inscribió desde la página web'],
  [/^\/api\/publico\/renovacion$/, 'Renovó su membresía desde la página web'], [/^\/api\/publico\/reclamaciones$/, 'Llenó el Libro de Reclamaciones'],
  [/^\/api\/publico\/repartidores\/postular$/, 'Postuló como repartidor'], [/^\/api\/publico\/webhooks/, 'La pasarela de pagos avisó de un cobro'],
  [/^\/api\/repartidor\/ingresar$/, 'Entró al portal del repartidor'], [/^\/api\/repartidor\/salir$/, 'Salió del portal del repartidor'],
  [/^\/api\/repartidor\/pin$/, 'Cambió su PIN de repartidor'], [/^\/api\/repartidor\/pedidos\/\d+\/recoger$/, 'Recogió un pedido para entregar'],
  [/^\/api\/repartidor\/pedidos\/\d+\/entregar$/, 'Entregó un pedido']
];

function moduloDe(ruta) {
  const partes = ruta.replace(/^\/api\//, '').split('/');
  if (partes[0] === 'publico') return partes[1] === 'repartidores' ? 'delivery' : partes[1] === 'mi-cuenta' ? 'mi_cuenta' : 'web';
  if (partes[0] === 'repartidor') return 'delivery';
  return MODULO[partes[0]] || partes[0] || null;
}

module.exports = function bitacoraGeneral(req, res, next) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) || !req.path.startsWith('/api/')) return next();
  const marca = { anotado: false };
  res.on('finish', () => {
    if (marca.anotado || res.statusCode >= 400 || EXCLUIDAS.some(r => r.test(req.path))) return;
    const ruta = req.path.replace(/\/\d+(?=\/|$)/g, '/:id');
    const id = (req.path.match(/\/(\d+)(?=\/|$)/) || [])[1];
    const frase = (FRASES.find(([r]) => r.test(req.path)) || [])[1];
    const descripcion = frase ? `${frase}${id ? ` (#${id})` : ''}`
      : `${VERBO[req.method]} en ${ruta.replace(/^\/api\//, '').replace(/\//g, ' › ')}${id ? ` (registro #${id})` : ''}`;
    const extra = { modulo: moduloDe(req.path), entidad_id: id ? Number(id) : null, detalle: { ruta: `${req.method} ${ruta}` } };
    bitacora.desdeReq(req, 'OPERACION', descripcion, extra).catch(() => {});
  });
  bitacora.peticion.run(marca, next);
};
