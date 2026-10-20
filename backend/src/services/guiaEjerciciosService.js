// =============================================
// GIRL FIT - Guía de ejercicios: cómo se hace y qué músculos trabaja
// =============================================
// Datos del catálogo (frontend/compartido/js/data/ejercicios.json: músculo principal, secundarios y equipo) +
// guías (src/data/guias-ejercicios.json): 2 fotos (inicio y final) y pasos en español.
// Fotos: Free Exercise DB (github.com/yuhonas/free-exercise-db), de dominio público. Los pasos están
// escritos en español para GIRL FIT. Los ejercicios sin guía muestran igual sus músculos y equipo.
const path = require('path');
const { AppError } = require('../utils/errores');

let indice = null;
function cargar() {
  if (indice) return indice;
  const catalogo = require(path.join(__dirname, '../../../frontend/compartido/js/data/ejercicios.json'));
  const guias = require('../data/guias-ejercicios.json');
  indice = new Map();
  for (const e of catalogo) {
    const g = guias[e.id] || {};
    indice.set(e.nombre.toLowerCase(), {
      id: e.id, nombre: e.nombre, musculo: e.musculo, secundarios: e.secundarios || [], equipo: e.equipo,
      fotos: (g.fotos || []).map(f => '/img/ejercicios/' + f),
      pasos: g.pasos || null,
      fuente_fotos: g.fotos ? 'Free Exercise DB (dominio público)' : null
    });
  }
  return indice;
}

function guia(nombre) {
  const g = cargar().get(String(nombre || '').trim().toLowerCase());
  if (!g) throw new AppError('No encontramos ese ejercicio en el catálogo.', 404);
  return g;
}

// Miniaturas para listas (armador, plantillas, tarjetas): nombre -> { foto, musculo }
let miniaturas = null;
function fotos() {
  if (miniaturas) return miniaturas;
  miniaturas = {};
  for (const g of cargar().values()) if (g.fotos.length) miniaturas[g.nombre] = { foto: g.fotos[0], musculo: g.musculo };
  return miniaturas;
}

module.exports = { guia, fotos };
