// =============================================
// GIRL FIT - Fin de las ofertas en tiempo real
// =============================================
// Una oferta vale hasta el minuto de oferta_hasta incluido: al empezar el minuto siguiente el precio vuelve al
// normal (utils/constantes.js → precioVigente). El cobro siempre sale bien porque el servidor calcula el precio al
// momento, pero las pantallas abiertas (panel, web y app) seguirían mostrando la oferta hasta recargar.
// Este vigilante programa un temporizador para la próxima oferta que termina y, en ese momento, avisa por
// WebSocket ("productos" o "planes", y "portada" por el carrusel de ofertas) para que se actualicen solas.
const { pool } = require('../config/db');

const MAX_ESPERA_MS = 60 * 60 * 1000; // aunque la próxima termine en semanas, se revisa al menos cada hora
let temporizador = null;
let detenido = false;
let activo = false; // solo con el servidor real (servidorHttp.js); en las pruebas se activa a mano

// Segundos que faltan para el próximo fin de oferta de cada tabla (null = ninguna por terminar).
// Se calcula en MySQL (misma zona horaria que oferta_hasta) para no depender del reloj de Node.
async function proximoFin() {
  const consulta = (tabla) => `SELECT TIMESTAMPDIFF(SECOND, NOW(), MIN(oferta_hasta + INTERVAL 1 MINUTE)) AS s FROM ${tabla}
    WHERE precio_oferta IS NOT NULL AND oferta_hasta IS NOT NULL AND oferta_hasta + INTERVAL 1 MINUTE > NOW()`;
  const [[[p]], [[m]]] = await Promise.all([pool.query(consulta('productos')), pool.query(consulta('membresias'))]);
  return { productos: p.s === null ? null : Number(p.s), planes: m.s === null ? null : Number(m.s) };
}

// unref: el temporizador no impide que el proceso termine (pruebas, cierre del servidor)
function esperarY(ms, fn) { clearTimeout(temporizador); temporizador = setTimeout(fn, ms); temporizador.unref?.(); }

async function programar() {
  if (detenido) return;
  clearTimeout(temporizador);
  let fin;
  try { fin = await proximoFin(); } catch (e) {
    console.error('[ofertas] No se pudo revisar el fin de las ofertas:', e.message);
    return esperarY(5 * 60 * 1000, programar);
  }
  if (detenido) return;
  const valores = [fin.productos, fin.planes].filter(s => s !== null);
  if (!valores.length) return esperarY(MAX_ESPERA_MS, programar);
  const segundos = Math.min(...valores);
  const espera = segundos * 1000 + 1500; // un poco después del cambio de minuto
  if (espera > MAX_ESPERA_MS) return esperarY(MAX_ESPERA_MS, programar);
  const areas = [...(fin.productos === segundos ? ['productos'] : []), ...(fin.planes === segundos ? ['planes'] : []), 'portada'];
  esperarY(Math.max(espera, 1000), () => {
    require('../sockets/web').avisarWeb(areas);
    programar();
  });
}

// Al arrancar el servidor; y cada vez que se guarda una oferta (cambió cuál es la próxima en terminar)
function iniciar() { activo = true; detenido = false; programar().catch(() => {}); }
function reprogramar() { if (activo) programar().catch(() => {}); }
function detener() { detenido = true; activo = false; clearTimeout(temporizador); }

module.exports = { iniciar, reprogramar, detener, proximoFin };
