// =============================================
// GIRL FIT - Validación de patrones faciales antes de guardarlos
// =============================================
const galeria = require('./galeria');
const { nombreModelo } = require('./index');

const DIM_ESPERADA = 512; // ArcFace

class ErrorPatrones extends Error {
  constructor(mensaje, status = 400) { super(mensaje); this.status = status; }
}

// Lanza ErrorPatrones si los descriptores no sirven o el rostro ya es de otra clienta.
async function validarPatrones(descriptores, excluirClienteId = null) {
  if (!Array.isArray(descriptores) || descriptores.length === 0) {
    throw new ErrorPatrones('No se recibieron patrones faciales.');
  }
  if (descriptores.length > 20) throw new ErrorPatrones('Demasiados patrones en un solo registro.');
  for (const d of descriptores) {
    if (!Array.isArray(d) || d.length !== DIM_ESPERADA || d.some(x => typeof x !== 'number' || !isFinite(x))) {
      throw new ErrorPatrones('Patrón facial inválido. Recarga la página y vuelve a escanear.');
    }
  }
  const duplicado = await galeria.buscarDuplicado(descriptores, excluirClienteId);
  if (duplicado) {
    throw new ErrorPatrones(`Este rostro ya está registrado a nombre de ${duplicado.nombre}. Si es la misma persona, usa su ficha existente.`, 409);
  }
  return { modelo: nombreModelo() };
}

module.exports = { validarPatrones, ErrorPatrones };
