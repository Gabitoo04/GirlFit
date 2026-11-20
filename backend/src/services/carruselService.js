// =============================================
// GIRL FIT - Carrusel del inicio de la página web
// =============================================
// Diapositivas que arma el dueño (promociones, frases motivacionales, eventos) + las ofertas vigentes de
// membresías y productos, que se agregan solas mientras duran (interruptor: config_web.json -> carrusel_ofertas).
const repo = require('../repositories/sitioRepository');
const configWeb = require('./configWebService');
const { AppError } = require('../utils/errores');
const { esImagenReal } = require('../utils/imagen');
const validar = require('../utils/validar');
const { fechaLocal } = require('../utils/constantes');

const DESTINOS = ['membresias', 'tienda', 'espacios', 'entrenadoras', 'locales'];
const MAX_FOTO = 3 * 1024 * 1024; // ~2 MB de imagen en base64 (llega reducida a 1600 px)

// "X% Y%" con valores de 0 a 100 (se usa como object-position en la web); cualquier otra cosa = centrado
function encuadre(v) {
  const m = String(v || '').match(/^(\d{1,3}(?:\.\d+)?)% (\d{1,3}(?:\.\d+)?)%$/);
  if (!m || Number(m[1]) > 100 || Number(m[2]) > 100) return '50% 50%';
  return `${Math.round(Number(m[1]))}% ${Math.round(Number(m[2]))}%`;
}

function datos(d) {
  const fecha = (v, campo) => {
    if (v === undefined || v === null || v === '') return null;
    return validar.fecha(v, { campo, tipo: 'hastaUnAnio' });
  };
  const r = {
    titulo: validar.textoLibre(d.titulo, { campo: 'El título', max: 90, real: true }), // opcional si hay imagen (banner)
    texto: validar.textoLibre(d.texto, { campo: 'El texto', max: 160, real: true }),
    boton_texto: validar.textoLibre(d.boton_texto, { campo: 'El texto del botón', max: 30, real: true }),
    boton_destino: DESTINOS.includes(d.boton_destino) ? d.boton_destino : null,
    // Qué punto de la foto queda a la vista en el recuadro horizontal ("X% Y%"; se elige arrastrando la foto)
    encuadre: encuadre(d.encuadre),
    // Recortar: llena el recuadro 4:3. Completa: la imagen entera (banners, fotos verticales) sin recortar
    ajuste: d.ajuste === 'Completa' ? 'Completa' : 'Recortar',
    desde: fecha(d.desde, 'La fecha "desde"'),
    hasta: fecha(d.hasta, 'La fecha "hasta"'),
    orden: validar.entero(d.orden, { campo: 'El orden', min: 0, max: 999, porDefecto: 0 }),
    estado: ['Activo', 'Inactivo'].includes(d.estado) ? d.estado : 'Activo'
  };
  if (r.desde && r.hasta && r.hasta < r.desde) throw new AppError('La fecha "hasta" no puede ser anterior a "desde".');
  if (r.boton_texto && !r.boton_destino) throw new AppError('Elige a qué página lleva el botón.');
  if (!r.boton_texto) r.boton_destino = null;
  if (d.foto !== undefined) { // sin cambio si no se envía
    const foto = d.foto || null;
    if (foto) {
      if (!/^data:image\/(png|jpe?g|webp);base64,/.test(foto) || !esImagenReal(foto)) throw new AppError('La foto debe ser una imagen PNG, JPG o WEBP.');
      if (foto.length > MAX_FOTO) throw new AppError('La foto es muy pesada (máximo 2 MB).');
    }
    r.foto = foto;
  }
  return r;
}

const ofertasAutomaticas = () => configWeb.leer().carrusel_ofertas !== false;

async function listar() {
  return { diapositivas: await repo.carrusel.listar(false), ofertas_automaticas: ofertasAutomaticas() };
}

async function guardar(id, d) {
  const r = datos(d);
  // Sin título debe tener imagen (un banner que ya trae su texto); sin ninguno no habría nada que mostrar
  if (!r.titulo) {
    const foto = r.foto !== undefined ? r.foto : (id ? await repo.carrusel.tieneFoto(id) : false);
    if (!foto) throw new AppError('Escribe un título o sube una imagen.');
  }
  const nombre = r.titulo || 'Banner sin título';
  if (id) {
    if (!await repo.carrusel.actualizar(id, r)) throw new AppError('Diapositiva no encontrada.', 404);
    return { id: Number(id), titulo: nombre };
  }
  return { id: await repo.carrusel.crear(r), titulo: nombre };
}

async function eliminar(id) {
  const d = await repo.carrusel.buscar(id);
  if (!d) throw new AppError('Diapositiva no encontrada.', 404);
  await repo.carrusel.eliminar(id);
  return d;
}

function elegirOfertasAutomaticas(activo) {
  configWeb.guardarAjuste('carrusel_ofertas', !!activo);
  return { ofertas_automaticas: !!activo };
}

// ---------- Para la página web ----------
const soles = (n) => 'S/ ' + Number(n).toFixed(2).replace(/\.00$/, '');
const horaOferta = (f) => {
  const h = String(f).slice(11, 16);
  if (!h || h === '23:59') return '';
  const [hh, mm] = h.split(':').map(Number);
  return `, ${hh % 12 || 12}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'a. m.' : 'p. m.'}`;
};
const fechaCorta = (f) => (f ? String(f).slice(8, 10) + '/' + String(f).slice(5, 7) : '');

// Diapositivas vigentes hoy (las del dueño primero, por orden) + una por cada oferta vigente
async function publicas() {
  const hoy = fechaLocal();
  // La foto va por su propia dirección con caché larga (fotosPublicasService), no en base64 dentro del JSON
  const fotoDe = (d) => (!d.hay_foto ? null : d.foto_ruta ? d.ruta : `/api/publico/carrusel/${d.id}/foto?v=${d.foto_v}`);
  const manuales = (await repo.carrusel.listarPublicas())
    .filter(d => (!d.desde || d.desde <= hoy) && (!d.hasta || d.hasta >= hoy))
    .map(d => ({ tipo: 'manual', titulo: d.titulo, texto: d.texto, foto: fotoDe(d), encuadre: d.encuadre, ajuste: d.ajuste, boton_texto: d.boton_texto, boton_destino: d.boton_destino }));
  if (!ofertasAutomaticas()) return manuales;

  const web = require('./webService'); // aquí: webService usa otros servicios que cargan este módulo
  const [planes, productos] = await Promise.all([web.planes(), web.productos()]);
  // "hasta el 20/11" (o "hasta el 20/11, 6:00 p. m." si no termina al final del día)
  const hasta = (o) => (o.oferta_hasta ? ` · hasta el ${fechaCorta(o.oferta_hasta)}${horaOferta(o.oferta_hasta)}` : '');
  const ofertas = [
    ...planes.filter(p => p.precio_normal).map(p => ({
      tipo: 'oferta', titulo: `${p.nombre} a ${soles(p.precio)}`, texto: `Antes ${soles(p.precio_normal)}${hasta(p)}`,
      foto: null, boton_texto: 'Inscríbete', boton_destino: 'membresias'
    })),
    ...productos.filter(p => p.precio_normal).map(p => ({
      tipo: 'oferta', titulo: `${p.nombre} a ${soles(p.precio)}`, texto: `Antes ${soles(p.precio_normal)}${hasta(p)}`,
      foto: p.imagen || null, boton_texto: 'Comprar', boton_destino: 'tienda'
    }))
  ];
  return [...manuales, ...ofertas];
}

module.exports = { listar, guardar, eliminar, elegirOfertasAutomaticas, publicas, DESTINOS };
